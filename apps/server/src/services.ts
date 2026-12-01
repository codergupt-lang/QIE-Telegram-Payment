import { randomBytes } from "node:crypto";
import { getAddress, isAddressEqual, verifyMessage, zeroHash, type Address, type Hex } from "viem";
import type { Api, InlineKeyboard } from "grammy";
import {
  PAYMENT_KIND, cardRef, formatAmount, linkMessage, normalizeQieName, normalizeUsername, recipientRefForUserId,
  recipientRefForUsername, shareRef, splitShares, tokenByAddress, tokensFor, txUrl, claimEscrowAbi, type Token,
} from "@qiepay/shared";
import type { Config } from "./config.js";
import type { Db } from "./db.js";
import type { Chainish } from "./chain.js";
import { trustSnapshot, type QieIdClient, type ReputationClient, type TrustSnapshot } from "./identity.js";
import { renderCard, shortAddr } from "./render.js";
import { cardFromRow, depositFromRow, shareFromRow, type Card, type CardKind, type Deposit, type Share } from "./types.js";
import type { SessionUser } from "./auth.js";

/** An error whose message is safe and useful to show to the user. */
export class UserError extends Error {}

export interface ChatRef {
  id: number;
  title?: string;
}

export interface Creator {
  id: number;
  username?: string;
  firstName: string;
}

export type RecipientInput =
  | { kind: "name"; name: string }
  | { kind: "user"; userId?: number; username?: string }
  | { kind: "address"; address: Address };

export interface Logger {
  info(obj: unknown, msg?: string): void;
  warn(obj: unknown, msg?: string): void;
  error(obj: unknown, msg?: string): void;
}

export interface Deps {
  config: Config;
  db: Db;
  qieId: QieIdClient;
  reputation: ReputationClient;
  chain: Chainish;
  /** Telegram Bot API (grammY). */
  api: Api;
  botUsername: string;
  log: Logger;
}

export function newId(): string {
  // 12 chars of base64url: ~72 bits, fits easily in a Telegram start parameter.
  return randomBytes(9).toString("base64url");
}

export function displayName(u: { username?: string | null; firstName?: string; first_name?: string }): string {
  return u.username ? `@${u.username}` : (u.firstName ?? u.first_name ?? "Someone");
}

/** Contract call the Mini App should make for a card (amounts as decimal strings). */
export type PlannedCall =
  | {
      fn: "pay";
      payment: { to: Address; token: Address; amount: string; ref: Hex; splitId: Hex; kind: number; name: string; memo: string };
    }
  | {
      fn: "payToHandle";
      payment: { token: Address; amount: string; ref: Hex; recipientRef: Hex; handle: string; memo: string };
    };

export interface PayPlan {
  cardId: string;
  kind: CardKind;
  status: Card["status"];
  chainId: number;
  router: Address;
  token: { symbol: string; address: Address; decimals: number };
  amount: string;
  memo: string;
  creator: string;
  recipient: { label: string; name: string | null; address: string | null; username: string | null };
  route: Card["route"];
  trust: TrustSnapshot | null;
  /** Set when the recipient's QIE ID now points to a different wallet than when the card was posted. */
  ownerChanged: boolean;
  call: PlannedCall | null;
  shares?: { username: string; amount: string; paid: boolean; mine: boolean; call: PlannedCall | null }[];
  paidTx: string | null;
  claimWindowDays: number;
}

export class Services {
  constructor(private d: Deps) {}

  get config() {
    return this.d.config;
  }

  // ------------------------------------------------------------------ links to the Mini App

  /** Link that opens the Mini App with a start parameter. Works in groups (t.me direct link). */
  miniAppLink(param: string): string {
    const { MINIAPP_SHORT_NAME, PUBLIC_URL } = this.d.config;
    if (MINIAPP_SHORT_NAME) return `https://t.me/${this.d.botUsername}/${MINIAPP_SHORT_NAME}?startapp=${param}`;
    return `${PUBLIC_URL.replace(/\/$/, "")}/?p=${param}`;
  }

  txLink(hash: string): string {
    try {
      return txUrl(this.d.config.CHAIN_ID, hash);
    } catch {
      return `${this.d.config.PUBLIC_URL}/?tx=${hash}`;
    }
  }

  // ------------------------------------------------------------------ users & links

  async recordUser(u: { id: number; username?: string; first_name: string; is_bot?: boolean }) {
    if (u.is_bot) return;
    await this.d.db.query(
      `INSERT INTO tg_users (id, username, first_name) VALUES ($1, $2, $3)
       ON CONFLICT (id) DO UPDATE SET username = EXCLUDED.username, first_name = EXCLUDED.first_name, updated_at = now()
       WHERE tg_users.username IS DISTINCT FROM EXCLUDED.username OR tg_users.first_name IS DISTINCT FROM EXCLUDED.first_name`,
      [u.id, u.username ?? null, u.first_name],
    );
  }

  async userByUsername(username: string): Promise<{ id: string; username: string } | null> {
    const r = await this.d.db.query(
      "SELECT id, username FROM tg_users WHERE lower(username) = $1 ORDER BY updated_at DESC LIMIT 1",
      [normalizeUsername(username)],
    );
    return r.rows[0] ?? null;
  }

  async linkOf(userId: number | string): Promise<{ name: string; address: Address } | null> {
    const r = await this.d.db.query("SELECT name, address FROM links WHERE tg_user_id = $1", [userId]);
    return r.rows[0] ? { name: r.rows[0].name, address: getAddress(r.rows[0].address) } : null;
  }

  async labelFor(address: string): Promise<string> {
    const r = await this.d.db.query("SELECT name FROM links WHERE lower(address) = lower($1) LIMIT 1", [address]);
    if (r.rows[0]) return r.rows[0].name;
    try {
      const names = await this.d.qieId.namesOf(address);
      if (names[0]) return names[0].domainName;
    } catch (e) {
      this.d.log.warn({ err: String(e) }, "reverse lookup failed");
    }
    return shortAddr(address);
  }

  async trustFor(subject: string): Promise<TrustSnapshot> {
    try {
      return trustSnapshot(await this.d.reputation.get(subject), this.d.config.LOW_TRUST_SCORE);
    } catch (e) {
      this.d.log.warn({ err: String(e), subject }, "reputation lookup failed");
      return trustSnapshot(null, this.d.config.LOW_TRUST_SCORE);
    }
  }

  /** Full reputation (score, penalty, per-factor points) for the user's own breakdown. */
  async reputationOf(subject: string) {
    try {
      return await this.d.reputation.get(subject);
    } catch (e) {
      this.d.log.warn({ err: String(e), subject }, "reputation lookup failed");
      return null;
    }
  }

  private limitsCache: { at: number; value: { symbol: string; maxPerDeposit: string; dailyClaimLimit: string }[] } | null = null;

  private limitsRefreshing = false;

  /**
   * ClaimEscrow limits for /api/config. Never waits on the chain: returns the cached value (empty
   * until the first successful read) and refreshes in the background when it's older than 10 minutes.
   */
  escrowLimitsCached() {
    const stale = !this.limitsCache || Date.now() - this.limitsCache.at > 10 * 60 * 1000;
    if (stale && !this.limitsRefreshing) {
      this.limitsRefreshing = true;
      this.escrowLimits()
        .catch(() => {})
        .finally(() => {
          this.limitsRefreshing = false;
        });
    }
    return this.limitsCache?.value ?? [];
  }

  /** ClaimEscrow limits per currency, read from the contract (cached for 10 minutes). */
  async escrowLimits() {
    if (this.limitsCache && Date.now() - this.limitsCache.at < 10 * 60 * 1000) return this.limitsCache.value;
    const value = [];
    let failed = false;
    for (const t of tokensFor(this.d.config.CHAIN_ID)) {
      try {
        const [max, daily] = await this.d.chain.publicClient.readContract({
          address: this.d.chain.escrow, abi: claimEscrowAbi, functionName: "tokenLimits", args: [t.address],
        });
        if (max > 0n) {
          value.push({ symbol: t.symbol, maxPerDeposit: formatAmount(max, t.decimals), dailyClaimLimit: formatAmount(daily, t.decimals) });
        }
      } catch (e) {
        failed = true;
        this.d.log.warn({ err: String(e).slice(0, 200), token: t.symbol }, "escrow limit read failed");
      }
    }
    // Only cache a complete read, so an RPC outage doesn't pin an empty list for 10 minutes.
    if (!failed) this.limitsCache = { at: Date.now(), value };
    return failed ? (this.limitsCache?.value ?? value) : value;
  }

  async resolveName(name: string): Promise<Address> {
    const r = await this.d.qieId.resolve(name);
    if (!r) throw new UserError(`${name} is not a registered QIE ID.`);
    return r.owner;
  }

  // ------------------------------------------------------------------ card creation

  private async insertCard(c: {
    kind: CardKind;
    chat: ChatRef;
    creator: Creator;
    token: Token;
    amount: bigint;
    memo: string;
    recipientKind: Card["recipientKind"];
    recipientName?: string | null;
    recipientAddress?: string | null;
    recipientUserId?: number | string | null;
    recipientUsername?: string | null;
    route: Card["route"];
    recipientRef?: string | null;
    trust: TrustSnapshot | null;
  }): Promise<Card> {
    const id = newId();
    const r = await this.d.db.query(
      `INSERT INTO cards (id, kind, ref, chat_id, chat_title, creator_id, creator_name, token_address, token_symbol,
         token_decimals, amount, memo, recipient_kind, recipient_name, recipient_address, recipient_user_id,
         recipient_username, route, recipient_ref, trust)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20) RETURNING *`,
      [
        id, c.kind, cardRef(id), c.chat.id, c.chat.title ?? null, c.creator.id, displayName(c.creator),
        c.token.address, c.token.symbol, c.token.decimals, c.amount.toString(), c.memo, c.recipientKind,
        c.recipientName ?? null, c.recipientAddress ?? null, c.recipientUserId ?? null, c.recipientUsername ?? null,
        c.route, c.recipientRef ?? null, c.trust ? JSON.stringify(c.trust) : null,
      ],
    );
    return cardFromRow(r.rows[0]);
  }

  /** /pay and /tip. */
  async createPayment(p: {
    kind: "pay" | "tip";
    chat: ChatRef;
    creator: Creator;
    token: Token;
    amount: bigint;
    memo: string;
    recipient: RecipientInput;
  }): Promise<Card> {
    const base = { kind: p.kind, chat: p.chat, creator: p.creator, token: p.token, amount: p.amount, memo: p.memo };
    const r = p.recipient;

    if (r.kind === "name") {
      const owner = await this.resolveName(r.name);
      return this.insertCard({
        ...base, recipientKind: "name", recipientName: r.name, recipientAddress: owner, route: "direct",
        trust: await this.trustFor(owner),
      });
    }

    if (r.kind === "address") {
      return this.insertCard({
        ...base, recipientKind: "address", recipientAddress: r.address, route: "direct",
        trust: await this.trustFor(r.address),
      });
    }

    // Telegram user: by numeric id (tips, known users) or by @username.
    let userId = r.userId ?? null;
    let username = r.username ? normalizeUsername(r.username) : null;
    if (userId === null && username) {
      const known = await this.userByUsername(username);
      if (known) userId = Number(known.id);
    }
    if (userId !== null && userId === p.creator.id) throw new UserError("You can't pay yourself.");

    const link = userId !== null ? await this.linkOf(userId) : null;
    if (link) {
      const owner = await this.resolveName(link.name).catch(() => link.address);
      return this.insertCard({
        ...base, recipientKind: "user", recipientName: link.name, recipientAddress: owner, recipientUserId: userId,
        recipientUsername: username, route: "direct", trust: await this.trustFor(owner),
      });
    }

    if (!username && userId === null) throw new UserError("I couldn't tell who to pay.");
    if (!this.escrowAccepts(p.token)) {
      throw new UserError(
        `${username ? "@" + username : "They"} hasn't linked a QIE ID yet, and ${p.token.symbol} can't be held in escrow. ` +
          "Ask them to /link first, or send QIE.",
      );
    }
    const recipientRef = userId !== null ? recipientRefForUserId(userId) : recipientRefForUsername(username!);
    await this.d.db.query(
      "INSERT INTO recipient_refs (ref, user_id, username) VALUES ($1, $2, $3) ON CONFLICT (ref) DO NOTHING",
      [recipientRef, userId, username],
    );
    return this.insertCard({
      ...base, recipientKind: "user", recipientUserId: userId, recipientUsername: username, route: "escrow",
      recipientRef, trust: null,
    });
  }

  /** Tokens the escrow accepts. Set ESCROW_TOKENS to override (comma-separated symbols). */
  escrowAccepts(token: Token): boolean {
    const list = (process.env.ESCROW_TOKENS ?? "QIE,USDT,USDC,QUSDC").split(",").map((s) => s.trim().toUpperCase());
    return list.includes(token.symbol.toUpperCase());
  }

  private async organiserTarget(creator: Creator): Promise<{ name: string; address: Address }> {
    const link = await this.linkOf(creator.id);
    if (!link) throw new UserError("Link your QIE ID first with /link, so people know where to pay you.");
    const owner = await this.resolveName(link.name).catch(() => link.address);
    return { name: link.name, address: owner };
  }

  /** /request: anyone can pay the creator. */
  async createRequest(p: { chat: ChatRef; creator: Creator; token: Token; amount: bigint; memo: string }) {
    const t = await this.organiserTarget(p.creator);
    return this.insertCard({
      kind: "request", chat: p.chat, creator: p.creator, token: p.token, amount: p.amount, memo: p.memo,
      recipientKind: "user", recipientName: t.name, recipientAddress: t.address, recipientUserId: p.creator.id,
      recipientUsername: p.creator.username ?? null, route: "direct", trust: await this.trustFor(t.address),
    });
  }

  /** /split: each participant owes an equal share, paid to the organiser. */
  async createSplit(p: { chat: ChatRef; creator: Creator; token: Token; amount: bigint; memo: string; participants: string[] }) {
    const people = p.participants.filter((u) => u !== normalizeUsername(p.creator.username ?? ""));
    if (people.length === 0) throw new UserError("Add at least one other person to split with.");
    const share = splitShares(p.amount, people.length);
    if (share === 0n) throw new UserError("That amount is too small to split.");
    const t = await this.organiserTarget(p.creator);
    const card = await this.insertCard({
      kind: "split", chat: p.chat, creator: p.creator, token: p.token, amount: p.amount, memo: p.memo,
      recipientKind: "user", recipientName: t.name, recipientAddress: t.address, recipientUserId: p.creator.id,
      recipientUsername: p.creator.username ?? null, route: "direct", trust: await this.trustFor(t.address),
    });
    for (const username of people) {
      const known = await this.userByUsername(username);
      await this.d.db.query(
        "INSERT INTO split_shares (card_id, username, user_id, amount, ref) VALUES ($1, $2, $3, $4, $5)",
        [card.id, username, known?.id ?? null, share.toString(), shareRef(card.id, username)],
      );
    }
    return card;
  }

  async setMessageId(cardId: string, messageId: number) {
    await this.d.db.query("UPDATE cards SET message_id = $2 WHERE id = $1", [cardId, messageId]);
  }

  async cancelCard(cardId: string, byUserId: number): Promise<Card> {
    const card = await this.card(cardId);
    if (!card) throw new UserError("Card not found.");
    if (card.creatorId !== String(byUserId)) throw new UserError("Only the person who created this card can cancel it.");
    if (card.status !== "open") throw new UserError("This card can't be cancelled any more.");
    if (card.kind === "split" && (await this.shares(cardId)).some((s) => s.paidTx)) {
      throw new UserError("Someone has already paid their share.");
    }
    await this.d.db.query("UPDATE cards SET status = 'cancelled' WHERE id = $1 AND status = 'open'", [cardId]);
    return (await this.card(cardId))!;
  }

  // ------------------------------------------------------------------ reads & rendering

  async card(id: string): Promise<Card | null> {
    const r = await this.d.db.query("SELECT * FROM cards WHERE id = $1", [id]);
    return r.rows[0] ? cardFromRow(r.rows[0]) : null;
  }

  async shares(cardId: string): Promise<Share[]> {
    const r = await this.d.db.query("SELECT * FROM split_shares WHERE card_id = $1 ORDER BY username", [cardId]);
    return r.rows.map(shareFromRow);
  }

  async deposit(depositId: string | number | bigint): Promise<Deposit | null> {
    const r = await this.d.db.query("SELECT * FROM escrow_deposits WHERE deposit_id = $1", [String(depositId)]);
    return r.rows[0] ? depositFromRow(r.rows[0]) : null;
  }

  async render(card: Card): Promise<{ text: string; keyboard?: InlineKeyboard }> {
    const shares = card.kind === "split" ? await this.shares(card.id) : undefined;
    const deposit = card.depositId ? await this.deposit(card.depositId) : null;
    const payerLabel = card.paidByAddress ? await this.labelFor(card.paidByAddress) : null;
    let claimerName: string | null = null;
    if (deposit?.claimedTgUserId) claimerName = (await this.linkOf(deposit.claimedTgUserId))?.name ?? null;
    else if (deposit?.claimedBy) claimerName = await this.labelFor(deposit.claimedBy);
    return renderCard({
      card, shares, deposit, payerLabel, claimerName,
      links: {
        pay: this.miniAppLink(`c_${card.id}`),
        claim: card.depositId ? this.miniAppLink(`k_${card.depositId}`) : undefined,
        tx: (h) => this.txLink(h),
      },
      claimWindowDays: this.d.config.CLAIM_WINDOW_DAYS,
    });
  }

  /** Re-renders the card's Telegram message after a state change. */
  async refreshMessage(cardId: string) {
    const card = await this.card(cardId);
    if (!card?.messageId) return;
    const { text, keyboard } = await this.render(card);
    try {
      await this.d.api.editMessageText(Number(card.chatId), Number(card.messageId), text, {
        parse_mode: "HTML",
        reply_markup: keyboard ?? { inline_keyboard: [] },
        link_preview_options: { is_disabled: true },
      });
    } catch (e) {
      if (!String(e).includes("message is not modified")) this.d.log.warn({ err: String(e), cardId }, "edit failed");
    }
  }

  // ------------------------------------------------------------------ Mini App: payment plan

  private tokenOf(card: Card) {
    return { symbol: card.tokenSymbol, address: getAddress(card.tokenAddress), decimals: card.tokenDecimals };
  }

  async plan(cardId: string, user: SessionUser | null): Promise<PayPlan> {
    let card = await this.card(cardId);
    if (!card) throw new UserError("This payment card doesn't exist.");

    // Look the name up again at payment time, in case the QIE ID changed hands.
    let ownerChanged = false;
    if (card.status === "open" && card.route === "direct" && card.recipientName) {
      const owner = await this.d.qieId.resolve(card.recipientName).catch(() => null);
      if (owner && card.recipientAddress && !isAddressEqual(owner.owner, card.recipientAddress as Address)) {
        ownerChanged = true;
        const trust = await this.trustFor(owner.owner);
        await this.d.db.query("UPDATE cards SET recipient_address = $2, trust = $3 WHERE id = $1", [
          card.id, owner.owner, JSON.stringify(trust),
        ]);
        card = (await this.card(cardId))!;
        await this.refreshMessage(card.id);
      }
    }

    const token = this.tokenOf(card);
    const label = card.recipientName ?? (card.recipientUsername ? `@${card.recipientUsername}` : shortAddr(card.recipientAddress ?? ""));
    const base: Omit<PayPlan, "call" | "shares"> = {
      cardId: card.id,
      kind: card.kind,
      status: card.status,
      chainId: this.d.chain.chain.id,
      router: this.d.chain.router,
      token,
      amount: card.amount.toString(),
      memo: card.memo,
      creator: card.creatorName,
      recipient: { label, name: card.recipientName, address: card.recipientAddress, username: card.recipientUsername },
      route: card.route,
      trust: card.trust,
      ownerChanged,
      paidTx: card.paidTx,
      claimWindowDays: this.d.config.CLAIM_WINDOW_DAYS,
    };

    if (card.kind === "split") {
      const shares = await this.shares(card.id);
      const me = user?.username ? normalizeUsername(user.username) : null;
      return {
        ...base,
        call: null,
        shares: shares.map((s) => ({
          username: s.username,
          amount: s.amount.toString(),
          paid: !!s.paidTx,
          mine: s.username === me || (s.userId !== null && user !== null && s.userId === String(user.id)),
          call:
            s.paidTx || card!.status !== "open"
              ? null
              : {
                  fn: "pay",
                  payment: {
                    to: getAddress(card!.recipientAddress!), token: token.address, amount: s.amount.toString(),
                    ref: s.ref as Hex, splitId: card!.ref as Hex, kind: PAYMENT_KIND.split, name: card!.recipientName ?? "",
                    memo: card!.memo,
                  },
                },
        })),
      };
    }

    if (card.status !== "open") return { ...base, call: null };

    if (card.route === "escrow") {
      return {
        ...base,
        call: {
          fn: "payToHandle",
          payment: {
            token: token.address, amount: card.amount.toString(), ref: card.ref as Hex, recipientRef: card.recipientRef as Hex,
            handle: card.recipientUsername ? `@${card.recipientUsername}` : "", memo: card.memo,
          },
        },
      };
    }

    return {
      ...base,
      call: {
        fn: "pay",
        payment: {
          to: getAddress(card.recipientAddress!), token: token.address, amount: card.amount.toString(), ref: card.ref as Hex,
          splitId: zeroHash, kind: PAYMENT_KIND[card.kind], name: card.recipientName ?? "", memo: card.memo,
        },
      },
    };
  }

  // ------------------------------------------------------------------ linking

  async linkChallenge(user: SessionUser, nameInput: string, addressInput: string) {
    const name = normalizeQieName(nameInput);
    if (!name) throw new UserError("That isn't a valid QIE ID.");
    const address = getAddress(addressInput);
    const owner = await this.resolveName(name);
    if (!isAddressEqual(owner, address)) {
      throw new UserError(`The connected wallet doesn't own ${name}. Connect the wallet that holds it.`);
    }
    const nonce = randomBytes(16).toString("hex");
    const issuedAt = new Date();
    await this.d.db.query(
      `INSERT INTO link_challenges (nonce, tg_user_id, name, address, issued_at, expires_at)
       VALUES ($1, $2, $3, $4, $5, $5::timestamptz + interval '10 minutes')`,
      [nonce, user.id, name, address, issuedAt.toISOString()],
    );
    return { nonce, message: linkMessage({ telegramUserId: user.id, name, address, nonce, issuedAt: issuedAt.toISOString() }) };
  }

  async verifyLink(user: SessionUser, nonce: string, signature: Hex, via: "command" | "claim" = "command") {
    const r = await this.d.db.query(
      "UPDATE link_challenges SET used = true WHERE nonce = $1 AND tg_user_id = $2 AND NOT used AND expires_at > now() RETURNING *",
      [nonce, user.id],
    );
    const ch = r.rows[0];
    if (!ch) throw new UserError("This link request expired. Please try again.");
    const address = getAddress(ch.address);
    const message = linkMessage({
      telegramUserId: user.id, name: ch.name, address, nonce, issuedAt: new Date(ch.issued_at).toISOString(),
    });
    const ok = await verifyMessage({ address, message, signature }).catch(() => false);
    const okOnChain = ok || (await this.d.chain.publicClient.verifyMessage({ address, message, signature }).catch(() => false));
    if (!okOnChain) throw new UserError("The signature doesn't match the wallet.");
    // Ownership may have changed in the last few minutes; check again.
    if (!isAddressEqual(await this.resolveName(ch.name), address)) throw new UserError(`The wallet no longer owns ${ch.name}.`);

    if (via === "claim") {
      const open = await this.openClaims(user);
      if (open.length === 0) via = "command";
    }
    const client = await this.d.db.connect();
    try {
      await client.query("BEGIN");
      // A name can be linked to one Telegram account; the newest proof of ownership wins.
      await client.query("DELETE FROM links WHERE name = $1 AND tg_user_id <> $2", [ch.name, user.id]);
      await client.query(
        `INSERT INTO links (tg_user_id, name, address, via) VALUES ($1, $2, $3, $4)
         ON CONFLICT (tg_user_id) DO UPDATE SET name = EXCLUDED.name, address = EXCLUDED.address, linked_at = now()`,
        [user.id, ch.name, address, via],
      );
      await client.query(
        `INSERT INTO tg_users (id, username, first_name) VALUES ($1, $2, $3)
         ON CONFLICT (id) DO UPDATE SET username = EXCLUDED.username, updated_at = now()`,
        [user.id, user.username ?? null, user.firstName],
      );
      await client.query("COMMIT");
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
    this.d.log.info({ userId: user.id, name: ch.name, via }, "linked");
    return { name: ch.name as string, address };
  }

  async unlink(userId: number) {
    await this.d.db.query("DELETE FROM links WHERE tg_user_id = $1", [userId]);
  }

  // ------------------------------------------------------------------ claims

  private refsFor(user: SessionUser): string[] {
    const refs = [recipientRefForUserId(user.id)];
    if (user.username) refs.push(recipientRefForUsername(user.username));
    return refs;
  }

  async openClaims(user: SessionUser) {
    const r = await this.d.db.query(
      `SELECT d.*, c.creator_name, c.memo, c.chat_title FROM escrow_deposits d LEFT JOIN cards c ON c.id = d.card_id
       WHERE d.recipient_ref = ANY($1) AND d.status = 'open' ORDER BY d.deposit_id`,
      [this.refsFor(user)],
    );
    return r.rows.map((row) => {
      const d = depositFromRow(row);
      const t = tokenByAddress(this.d.config.CHAIN_ID, d.tokenAddress);
      const decimals = t?.decimals ?? 18;
      return {
        depositId: d.depositId,
        token: { symbol: t?.symbol ?? "tokens", address: d.tokenAddress, decimals },
        amount: d.amount.toString(),
        amountText: `${formatAmount(d.amount, decimals)} ${t?.symbol ?? ""}`.trim(),
        from: (row.creator_name as string | null) ?? shortAddr(d.senderAddress),
        memo: (row.memo as string | null) ?? "",
        chat: (row.chat_title as string | null) ?? null,
        expiry: d.expiry.toISOString(),
        expired: d.expiry.getTime() < Date.now(),
      };
    });
  }

  /**
   * Signs a ClaimEscrow approval for the user's linked wallet, and (by default) submits the claim
   * from the bot's relayer so the user needs no gas.
   */
  async approveClaim(user: SessionUser, depositId: string, relay = true) {
    const deposit = await this.deposit(depositId);
    if (!deposit || !this.refsFor(user).includes(deposit.recipientRef)) {
      throw new UserError("This payment isn't addressed to you.");
    }
    if (deposit.status !== "open") throw new UserError("This payment has already been claimed or refunded.");
    const link = await this.linkOf(user.id);
    if (!link) throw new UserError("Link a QIE ID first, then claim.");
    if ((await this.d.chain.depositStatus(BigInt(depositId))) !== 1) {
      throw new UserError("This payment has already been claimed or refunded.");
    }
    const deadline = BigInt(Math.floor(Date.now() / 1000) + 20 * 60);
    const signature = await this.d.chain.signClaim(BigInt(depositId), link.address, deadline);
    await this.d.db.query("UPDATE escrow_deposits SET claimed_tg_user_id = $2 WHERE deposit_id = $1", [depositId, user.id]);

    let txHash: Hex | null = null;
    if (relay) {
      try {
        txHash = await this.d.chain.relayClaim(BigInt(depositId), link.address, deadline, signature);
      } catch (e) {
        this.d.log.warn({ err: String(e), depositId }, "relayed claim failed; returning signature for the user to submit");
      }
    }
    return {
      escrow: this.d.chain.escrow,
      depositId,
      recipient: link.address,
      name: link.name,
      deadline: deadline.toString(),
      signature,
      txHash,
    };
  }

  async sentDeposits(sender: string) {
    const r = await this.d.db.query(
      `SELECT d.*, c.recipient_username FROM escrow_deposits d LEFT JOIN cards c ON c.id = d.card_id
       WHERE lower(d.sender_address) = lower($1) ORDER BY d.deposit_id DESC LIMIT 50`,
      [sender],
    );
    return r.rows.map((row) => {
      const d = depositFromRow(row);
      const t = tokenByAddress(this.d.config.CHAIN_ID, d.tokenAddress);
      return {
        depositId: d.depositId,
        to: row.recipient_username ? `@${row.recipient_username}` : "a Telegram user",
        amountText: `${formatAmount(d.amount, t?.decimals ?? 18)} ${t?.symbol ?? ""}`.trim(),
        status: d.status,
        expiry: d.expiry.toISOString(),
        refundable: d.status === "open" && d.expiry.getTime() <= Date.now(),
      };
    });
  }

  // ------------------------------------------------------------------ metrics

  async stats() {
    const q = async (sql: string) => (await this.d.db.query(sql)).rows[0];
    const [links, payments, groups, deposits] = await Promise.all([
      q("SELECT count(*)::int AS total, count(*) FILTER (WHERE via = 'claim')::int AS via_claim FROM links"),
      q("SELECT count(*)::int AS count, count(DISTINCT from_address)::int AS payers FROM payments"),
      q("SELECT count(DISTINCT chat_id)::int AS groups FROM cards WHERE chat_id < 0"),
      q(`SELECT count(*)::int AS total, count(*) FILTER (WHERE status = 'claimed')::int AS claimed,
           count(*) FILTER (WHERE status = 'refunded')::int AS refunded FROM escrow_deposits`),
    ]);
    const volume = await this.d.db.query(
      "SELECT token_address, sum(amount)::text AS total, count(*)::int AS n FROM payments GROUP BY token_address",
    );
    return {
      linkedUsers: links.total as number,
      linkedViaClaim: links.via_claim as number,
      payments: payments.count as number,
      uniquePayers: payments.payers as number,
      activeGroups: groups.groups as number,
      escrowDeposits: deposits.total as number,
      claims: deposits.claimed as number,
      refunds: deposits.refunded as number,
      claimRate: deposits.total ? deposits.claimed / deposits.total : null,
      volume: volume.rows.map((v) => {
        const t = tokenByAddress(this.d.config.CHAIN_ID, v.token_address);
        return {
          token: t?.symbol ?? v.token_address,
          amount: formatAmount(BigInt(v.total), t?.decimals ?? 18),
          count: v.n as number,
        };
      }),
    };
  }

  /** Tells the escrow recipient about their payment (DM if they have started the bot). */
  async notifyEscrowRecipient(card: Card) {
    if (!card.recipientUserId) return;
    const text =
      `You have <b>${formatAmount(card.amount, card.tokenDecimals)} ${card.tokenSymbol}</b> waiting from ${card.creatorName}` +
      `${card.chatTitle ? ` in ${card.chatTitle}` : ""}. Claim it with a free QIE ID.`;
    try {
      await this.d.api.sendMessage(Number(card.recipientUserId), text, {
        parse_mode: "HTML",
        reply_markup: { inline_keyboard: [[{ text: "Claim", url: this.miniAppLink(`k_${card.depositId}`) }]] },
      });
    } catch {
      // They haven't started the bot; the group card mentions them instead.
    }
  }

  /** Status of each external dependency, for /api/health?deep=1. Reveals no secrets. */
  async diagnostics() {
    const rpc = await this.d.chain.publicClient
      .getBlockNumber({ cacheTime: 0 })
      .then((b) => ({ ok: true, block: b.toString() }), (e) => ({ ok: false, error: String(e).slice(0, 200) }));
    const qieId = await this.d.qieId
      .namesOf("0xdD4B6dc6100FdBf2AFd76b25e22e2456a3691E2F")
      .then(() => ({ ok: true }), (e) => ({ ok: false, error: String(e).slice(0, 200) }));
    const rep = await this.d.reputation.ping();
    const key = this.d.config.REPUTATION_API_KEY;
    const lastBlock = (await this.d.db.query("SELECT value FROM kv WHERE key = 'listener:last_block'")).rows[0]?.value ?? null;
    return {
      rpc,
      listenerLastBlock: lastBlock,
      qieId,
      reputation: {
        ok: rep.status === 200,
        status: rep.status,
        error: rep.error,
        // Shape of the configured key only, to spot paste mistakes (quotes, spaces, wrong key).
        key: { length: key.length, prefix: key.slice(0, 8), hasWhitespace: /\s/.test(key), hasQuotes: /["']/.test(key) },
      },
      walletConnectConfigured: !!this.d.config.WALLETCONNECT_PROJECT_ID,
    };
  }

  get db() {
    return this.d.db;
  }
  get api() {
    return this.d.api;
  }
  get log() {
    return this.d.log;
  }
  get chain() {
    return this.d.chain;
  }
  get qieId() {
    return this.d.qieId;
  }
}
