import { isAddressEqual, parseEventLogs, type Address, type Hex, type Log } from "viem";
import type pg from "pg";
import { PAYMENT_KIND, claimEscrowAbi, formatAmount, payRouterAbi } from "@qiepay/shared";
import type { Services } from "./services.js";
import { cardFromRow, shareFromRow, type Card } from "./types.js";
import { esc } from "./render.js";

const abi = [...payRouterAbi, ...claimEscrowAbi] as const;
const LAST_BLOCK_KEY = "listener:last_block";
const MAX_RANGE = 2000n;

type Effect = () => Promise<unknown>;

/**
 * Watches PayRouter and ClaimEscrow events and updates cards in Telegram as payments land.
 * QIE's public RPC nodes don't support eth_subscribe, so this polls eth_getLogs.
 * Every log is handled once (processed_logs), so the poller and the early receipt check
 * (when the Mini App reports a tx hash) can both see the same log safely.
 */
export class Listener {
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private s: Services,
    private startBlock: bigint,
    private intervalMs: number,
  ) {}

  start() {
    const loop = async () => {
      try {
        await this.tick();
      } catch (e) {
        this.s.log.error({ err: String(e) }, "listener tick failed");
      } finally {
        if (this.timer !== null) this.timer = setTimeout(loop, this.intervalMs);
      }
    };
    this.timer = setTimeout(loop, 0);
  }

  stop() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  /** Process the next batch of blocks. Returns the last block processed. */
  async tick(): Promise<bigint> {
    if (this.running) return -1n;
    this.running = true;
    try {
      const { publicClient, router, escrow } = this.s.chain;
      const latest = await publicClient.getBlockNumber({ cacheTime: 0 });
      const stored = await this.s.db.query("SELECT value FROM kv WHERE key = $1", [LAST_BLOCK_KEY]);
      // With no START_BLOCK configured, begin near the chain head instead of scanning all of history.
      const fallbackStart = latest > 1000n ? latest - 1000n : 0n;
      let from = stored.rows[0] ? BigInt(stored.rows[0].value) + 1n : this.startBlock > 0n ? this.startBlock : fallbackStart;
      while (from <= latest) {
        const to = from + MAX_RANGE - 1n < latest ? from + MAX_RANGE - 1n : latest;
        const logs = await publicClient.getLogs({ address: [router, escrow], fromBlock: from, toBlock: to });
        await this.handleLogs(logs);
        await this.s.db.query(
          "INSERT INTO kv (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value",
          [LAST_BLOCK_KEY, to.toString()],
        );
        from = to + 1n;
      }
      return latest;
    } finally {
      this.running = false;
    }
  }

  /** Handle a transaction right away (the Mini App reports the hash after sending). */
  async processTransaction(hash: Hex) {
    const receipt = await this.s.chain.publicClient.waitForTransactionReceipt({ hash, timeout: 60_000 });
    const { router, escrow } = this.s.chain;
    await this.handleLogs(receipt.logs.filter((l) => isAddressEqual(l.address, router) || isAddressEqual(l.address, escrow)));
    return receipt.status;
  }

  async handleLogs(logs: Log[]) {
    const parsed = parseEventLogs({ abi, logs }).sort((a, b) =>
      a.blockNumber === b.blockNumber ? (a.logIndex ?? 0) - (b.logIndex ?? 0) : Number(a.blockNumber! - b.blockNumber!),
    );
    for (const log of parsed) {
      const effects: Effect[] = [];
      const client = await this.s.db.connect();
      try {
        await client.query("BEGIN");
        const fresh = await client.query(
          "INSERT INTO processed_logs (tx_hash, log_index) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING 1",
          [log.transactionHash, log.logIndex],
        );
        if (fresh.rowCount === 0) {
          await client.query("ROLLBACK");
          continue;
        }
        switch (log.eventName) {
          case "Deposited":
            await this.onDeposited(client, log.args);
            break;
          case "PaymentRouted":
            await this.onPayment(client, log.args, log.transactionHash!, log.logIndex!, log.blockNumber!, effects);
            break;
          case "Claimed":
            await this.onSettled(client, "claimed", log.args.depositId, log.args.recipient, log.transactionHash!, effects);
            break;
          case "Refunded":
            await this.onSettled(client, "refunded", log.args.depositId, log.args.sender, log.transactionHash!, effects);
            break;
        }
        await client.query("COMMIT");
      } catch (e) {
        await client.query("ROLLBACK");
        throw e;
      } finally {
        client.release();
      }
      for (const effect of effects) {
        await effect().catch((e) => this.s.log.warn({ err: String(e) }, "listener side effect failed"));
      }
    }
  }

  private async onDeposited(
    c: pg.PoolClient,
    a: { depositId: bigint; sender: Address; recipientRef: Hex; token: Address; amount: bigint; expiry: bigint },
  ) {
    await c.query(
      `INSERT INTO escrow_deposits (deposit_id, recipient_ref, sender_address, token_address, amount, expiry)
       VALUES ($1, $2, $3, $4, $5, to_timestamp($6)) ON CONFLICT (deposit_id) DO NOTHING`,
      [a.depositId.toString(), a.recipientRef, a.sender, a.token, a.amount.toString(), Number(a.expiry)],
    );
  }

  private async onPayment(
    c: pg.PoolClient,
    a: {
      ref: Hex; from: Address; to: Address; token: Address; amount: bigint; kind: number; splitId: Hex;
      depositId: bigint; name: string; memo: string;
    },
    txHash: Hex,
    logIndex: number,
    blockNumber: bigint,
    effects: Effect[],
  ) {
    const cardRow = (await c.query("SELECT * FROM cards WHERE ref = $1 FOR UPDATE", [a.ref])).rows[0];
    const shareRow = cardRow ? null : (await c.query("SELECT * FROM split_shares WHERE ref = $1 FOR UPDATE", [a.ref])).rows[0];

    await c.query(
      `INSERT INTO payments (tx_hash, log_index, block_number, ref, from_address, to_address, token_address, amount, kind,
         split_id, deposit_id, name, memo, card_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) ON CONFLICT DO NOTHING`,
      [
        txHash, logIndex, blockNumber.toString(), a.ref, a.from, a.to, a.token, a.amount.toString(), a.kind, a.splitId,
        a.depositId > 0n ? a.depositId.toString() : null, a.name, a.memo, cardRow?.id ?? shareRow?.card_id ?? null,
      ],
    );

    if (cardRow) {
      const card = cardFromRow(cardRow);
      if (card.status !== "open" || card.kind === "split") return;
      const sameToken = isAddressEqual(a.token, card.tokenAddress as Address);

      if (card.route === "direct") {
        const valid =
          a.kind !== PAYMENT_KIND.escrow && sameToken && a.amount >= card.amount &&
          !!card.recipientAddress && isAddressEqual(a.to, card.recipientAddress as Address);
        if (!valid) return this.s.log.warn({ cardId: card.id, txHash }, "payment does not match card; ignored");
        await c.query(
          "UPDATE cards SET status = 'paid', paid_tx = $2, paid_by_address = $3, paid_at = now() WHERE id = $1",
          [card.id, txHash, a.from],
        );
        effects.push(() => this.s.refreshMessage(card.id));
        return;
      }

      // Escrow route: the Deposited event from the same tx was handled just before this one.
      const dep = (await c.query("SELECT * FROM escrow_deposits WHERE deposit_id = $1", [a.depositId.toString()])).rows[0];
      const valid =
        a.kind === PAYMENT_KIND.escrow && sameToken && a.amount > 0n && isAddressEqual(a.to, this.s.chain.escrow) &&
        dep && dep.recipient_ref === card.recipientRef;
      if (!valid) return this.s.log.warn({ cardId: card.id, txHash }, "escrow payment does not match card; ignored");
      await c.query(
        `UPDATE cards SET status = 'escrowed', paid_tx = $2, paid_by_address = $3, paid_at = now(), deposit_id = $4
         WHERE id = $1`,
        [card.id, txHash, a.from, a.depositId.toString()],
      );
      await c.query("UPDATE escrow_deposits SET card_id = $2 WHERE deposit_id = $1", [a.depositId.toString(), card.id]);
      effects.push(() => this.s.refreshMessage(card.id));
      effects.push(() => this.announceEscrow(card.id));
      return;
    }

    if (shareRow) {
      const share = shareFromRow(shareRow);
      const card = cardFromRow((await c.query("SELECT * FROM cards WHERE id = $1 FOR UPDATE", [share.cardId])).rows[0]);
      const valid =
        card.status === "open" && !share.paidTx && a.kind === PAYMENT_KIND.split && a.splitId === card.ref &&
        isAddressEqual(a.token, card.tokenAddress as Address) && a.amount >= share.amount &&
        !!card.recipientAddress && isAddressEqual(a.to, card.recipientAddress as Address);
      if (!valid) return this.s.log.warn({ cardId: card.id, txHash }, "split payment does not match share; ignored");
      await c.query(
        "UPDATE split_shares SET paid_tx = $3, paid_by_address = $4, paid_at = now() WHERE card_id = $1 AND username = $2",
        [share.cardId, share.username, txHash, a.from],
      );
      const left = await c.query("SELECT 1 FROM split_shares WHERE card_id = $1 AND paid_tx IS NULL LIMIT 1", [card.id]);
      if (left.rowCount === 0) {
        await c.query("UPDATE cards SET status = 'paid', paid_at = now() WHERE id = $1", [card.id]);
      }
      effects.push(() => this.s.refreshMessage(card.id));
    }
  }

  private async onSettled(
    c: pg.PoolClient,
    status: "claimed" | "refunded",
    depositId: bigint,
    to: Address,
    txHash: Hex,
    effects: Effect[],
  ) {
    const r = await c.query(
      `UPDATE escrow_deposits SET status = $2, claimed_by = CASE WHEN $2 = 'claimed' THEN $3 ELSE claimed_by END,
         settled_tx = $4 WHERE deposit_id = $1 RETURNING card_id`,
      [depositId.toString(), status, to, txHash],
    );
    const cardId = r.rows[0]?.card_id as string | undefined;
    if (!cardId) return;
    await c.query("UPDATE cards SET status = $2 WHERE id = $1", [cardId, status]);
    effects.push(() => this.s.refreshMessage(cardId));
    if (status === "claimed") effects.push(() => this.announceClaim(cardId));
  }

  /** Posts a reply under the card that mentions the recipient, so Telegram notifies them. */
  private async announceEscrow(cardId: string) {
    const card = (await this.s.card(cardId)) as Card;
    if (!card.messageId) return;
    const who = card.recipientUsername ? `@${esc(card.recipientUsername)}` : "Hey";
    const amount = `${formatAmount(card.amount, card.tokenDecimals)} ${card.tokenSymbol}`;
    await this.s.api.sendMessage(
      Number(card.chatId),
      `${who}, you have <b>${amount}</b> waiting from ${esc(card.creatorName)}. Claim it with a free QIE ID.`,
      {
        parse_mode: "HTML",
        reply_parameters: { message_id: Number(card.messageId), allow_sending_without_reply: true },
        reply_markup: { inline_keyboard: [[{ text: `Claim ${amount}`, url: this.s.miniAppLink(`k_${card.depositId}`) }]] },
      },
    );
    await this.s.notifyEscrowRecipient(card);
  }

  private async announceClaim(cardId: string) {
    const card = (await this.s.card(cardId)) as Card;
    if (!card.messageId) return;
    const dep = card.depositId ? await this.s.deposit(card.depositId) : null;
    const link = dep?.claimedTgUserId ? await this.s.linkOf(dep.claimedTgUserId) : null;
    const who = card.recipientUsername ? `@${esc(card.recipientUsername)}` : "The recipient";
    await this.s.api.sendMessage(
      Number(card.chatId),
      `🎉 ${who} claimed their payment${link ? ` and joined QIEPay as <b>${esc(link.name)}</b>` : ""}.`,
      { parse_mode: "HTML", reply_parameters: { message_id: Number(card.messageId), allow_sending_without_reply: true } },
    );
  }
}
