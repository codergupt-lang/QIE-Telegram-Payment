import { InlineKeyboard } from "grammy";
import { formatAmount } from "@qiepay/shared";
import type { Card, Deposit, Share } from "./types.js";

export function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function shortAddr(a: string): string {
  return `${a.slice(0, 6)}…${a.slice(-4)}`;
}

export function amountText(card: Pick<Card, "tokenDecimals" | "tokenSymbol">, units: bigint): string {
  return `${formatAmount(units, card.tokenDecimals)} ${card.tokenSymbol}`;
}

export interface RenderLinks {
  /** Mini App link for paying this card. */
  pay: string;
  /** Mini App link for claiming the escrow deposit. */
  claim?: string;
  /** Explorer URL builder. */
  tx: (hash: string) => string;
}

export interface RenderInput {
  card: Card;
  shares?: Share[];
  deposit?: Deposit | null;
  /** Display label for whoever paid (QIE ID if known, else short address). */
  payerLabel?: string | null;
  /** QIE ID the escrow recipient linked when claiming. */
  claimerName?: string | null;
  links: RenderLinks;
  claimWindowDays: number;
}

function recipientLabel(card: Card): string {
  if (card.recipientKind === "name") return `<b>${esc(card.recipientName!)}</b>`;
  if (card.recipientKind === "user") {
    const handle = card.recipientUsername ? `@${esc(card.recipientUsername)}` : "this user";
    return card.recipientName ? `${handle} (<b>${esc(card.recipientName)}</b>)` : handle;
  }
  return `<code>${shortAddr(card.recipientAddress!)}</code>`;
}

function trustLines(card: Card): string[] {
  const t = card.trust;
  if (card.route === "escrow" || !t) return [];
  const badge = t.verified ? "✅ Verified" : "Not verified";
  const score = t.score === null ? "Trust score unavailable" : `Trust ${t.score.toFixed(0)}/100 (${esc(t.tier ?? "")})`;
  const lines = [`${badge} · ${score}`];
  if (t.warning) lines.push(`⚠️ <b>${esc(t.warning)}.</b> Double-check before paying.`);
  return lines;
}

function fmtDate(d: Date): string {
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

export function renderCard(input: RenderInput): { text: string; keyboard?: InlineKeyboard } {
  const { card } = input;
  switch (card.kind) {
    case "split":
      return renderSplit(input);
    case "request":
      return renderRequest(input);
    default:
      return renderPayOrTip(input);
  }
}

function renderPayOrTip({ card, deposit, payerLabel, claimerName, links, claimWindowDays }: RenderInput) {
  const amt = amountText(card, card.amount);
  const title = card.kind === "tip" ? "🎁 <b>Tip</b>" : "💸 <b>Payment</b>";
  const lines = [title, `From: ${esc(card.creatorName)}`];
  if (card.route === "escrow") {
    lines.push(`To: ${recipientLabel(card)} · no QIE ID linked yet`);
  } else {
    lines.push(`To: ${recipientLabel(card)}`);
    lines.push(...trustLines(card));
  }
  lines.push(`Amount: <b>${amt}</b>`);
  if (card.memo) lines.push(`For: ${esc(card.memo)}`);
  if (card.route === "direct" && card.recipientAddress && card.status === "open") {
    lines.push(`Wallet: <code>${card.recipientAddress}</code>`);
  }

  const kb = new InlineKeyboard();
  const who = card.recipientUsername ? `@${esc(card.recipientUsername)}` : "The recipient";
  switch (card.status) {
    case "open":
      if (card.route === "escrow") {
        lines.push(
          "",
          `🔒 The money is held in escrow until ${who} claims it with a free QIE ID. ` +
            `If it isn't claimed within ${claimWindowDays} days, the sender can take it back.`,
        );
      }
      kb.url(`Pay ${amt}`, links.pay).row().text("Cancel", `x:${card.id}`);
      break;
    case "paid":
      lines.push("", `✅ <b>Paid</b>${payerLabel ? ` by ${esc(payerLabel)}` : ""}`);
      if (card.paidTx) kb.url("View transaction", links.tx(card.paidTx));
      break;
    case "escrowed":
      lines.push(
        "",
        `🔒 <b>Waiting for ${who} to claim</b>`,
        `${who}, you have <b>${amt}</b> waiting. Claim it with a free QIE ID` +
          (deposit ? ` before ${fmtDate(deposit.expiry)}.` : "."),
      );
      if (links.claim) kb.url(`Claim ${amt}`, links.claim);
      if (card.paidTx) kb.row().url("View transaction", links.tx(card.paidTx));
      break;
    case "claimed":
      lines.push("", `✅ <b>Claimed</b> by ${who}${claimerName ? ` (<b>${esc(claimerName)}</b>)` : ""}`);
      if (deposit?.settledTx) kb.url("View claim", links.tx(deposit.settledTx));
      break;
    case "refunded":
      lines.push("", "↩️ <b>Not claimed in time.</b> Refunded to the sender.");
      break;
    case "cancelled":
      lines.push("", "✖️ Cancelled");
      break;
  }
  return { text: lines.join("\n"), keyboard: kb.inline_keyboard.length ? kb : undefined };
}

function renderSplit({ card, shares = [], links }: RenderInput) {
  const per = shares[0]?.amount ?? 0n;
  const people = shares.length + 1;
  const lines = [
    `🧾 <b>Split</b>${card.memo ? ` · ${esc(card.memo)}` : ""}`,
    `Organiser: ${esc(card.creatorName)} → ${recipientLabel(card)}`,
    ...trustLines(card),
    `Total: ${amountText(card, card.amount)} · ${people} people · <b>${amountText(card, per)} each</b>`,
    "",
  ];
  for (const s of shares) lines.push(`${s.paidTx ? "✅" : "⏳"} @${esc(s.username)}`);
  const paid = shares.filter((s) => s.paidTx).length;
  lines.push("", paid === shares.length ? "✅ <b>Everyone has paid</b>" : `${paid} of ${shares.length} paid`);
  const kb = new InlineKeyboard();
  if (card.status === "open") {
    kb.url(`Pay my share (${amountText(card, per)})`, links.pay);
    if (paid === 0) kb.row().text("Cancel", `x:${card.id}`);
  }
  if (card.status === "cancelled") lines.push("✖️ Cancelled");
  return { text: lines.join("\n"), keyboard: kb.inline_keyboard.length ? kb : undefined };
}

function renderRequest({ card, payerLabel, links }: RenderInput) {
  const amt = amountText(card, card.amount);
  const lines = [
    `🙋 <b>Request</b>${card.memo ? ` · ${esc(card.memo)}` : ""}`,
    `${esc(card.creatorName)} is asking for <b>${amt}</b>`,
    `Pay to: ${recipientLabel(card)}`,
    ...trustLines(card),
  ];
  const kb = new InlineKeyboard();
  if (card.status === "open") kb.url(`Pay ${amt}`, links.pay).row().text("Cancel", `x:${card.id}`);
  if (card.status === "paid") {
    lines.push("", `✅ <b>Paid</b>${payerLabel ? ` by ${esc(payerLabel)}` : ""}`);
    if (card.paidTx) kb.url("View transaction", links.tx(card.paidTx));
  }
  if (card.status === "cancelled") lines.push("", "✖️ Cancelled");
  return { text: lines.join("\n"), keyboard: kb.inline_keyboard.length ? kb : undefined };
}
