import type { TrustSnapshot } from "./identity.js";

export type CardKind = "pay" | "tip" | "split" | "request";
export type CardStatus = "open" | "paid" | "escrowed" | "claimed" | "refunded" | "cancelled";

export interface Card {
  id: string;
  kind: CardKind;
  ref: string;
  chatId: string;
  chatTitle: string | null;
  messageId: string | null;
  creatorId: string;
  creatorName: string; // "@handle" or first name
  tokenAddress: string;
  tokenSymbol: string;
  tokenDecimals: number;
  amount: bigint;
  memo: string;
  recipientKind: "name" | "user" | "address";
  recipientName: string | null;
  recipientAddress: string | null;
  recipientUserId: string | null;
  recipientUsername: string | null;
  route: "direct" | "escrow";
  recipientRef: string | null;
  trust: TrustSnapshot | null;
  status: CardStatus;
  paidTx: string | null;
  paidByAddress: string | null;
  depositId: string | null;
  createdAt: Date;
}

export interface Share {
  cardId: string;
  username: string;
  userId: string | null;
  amount: bigint;
  ref: string;
  paidTx: string | null;
  paidByAddress: string | null;
}

export interface Deposit {
  depositId: string;
  cardId: string | null;
  recipientRef: string;
  senderAddress: string;
  tokenAddress: string;
  amount: bigint;
  expiry: Date;
  status: "open" | "claimed" | "refunded";
  claimedBy: string | null;
  claimedTgUserId: string | null;
  settledTx: string | null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function cardFromRow(r: any): Card {
  return {
    id: r.id,
    kind: r.kind,
    ref: r.ref,
    chatId: r.chat_id,
    chatTitle: r.chat_title,
    messageId: r.message_id,
    creatorId: r.creator_id,
    creatorName: r.creator_name,
    tokenAddress: r.token_address,
    tokenSymbol: r.token_symbol,
    tokenDecimals: r.token_decimals,
    amount: BigInt(r.amount),
    memo: r.memo,
    recipientKind: r.recipient_kind,
    recipientName: r.recipient_name,
    recipientAddress: r.recipient_address,
    recipientUserId: r.recipient_user_id,
    recipientUsername: r.recipient_username,
    route: r.route,
    recipientRef: r.recipient_ref,
    trust: r.trust,
    status: r.status,
    paidTx: r.paid_tx,
    paidByAddress: r.paid_by_address,
    depositId: r.deposit_id,
    createdAt: r.created_at,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function shareFromRow(r: any): Share {
  return {
    cardId: r.card_id,
    username: r.username,
    userId: r.user_id,
    amount: BigInt(r.amount),
    ref: r.ref,
    paidTx: r.paid_tx,
    paidByAddress: r.paid_by_address,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function depositFromRow(r: any): Deposit {
  return {
    depositId: r.deposit_id,
    cardId: r.card_id,
    recipientRef: r.recipient_ref,
    senderAddress: r.sender_address,
    tokenAddress: r.token_address,
    amount: BigInt(r.amount),
    expiry: r.expiry,
    status: r.status,
    claimedBy: r.claimed_by,
    claimedTgUserId: r.claimed_tg_user_id,
    settledTx: r.settled_tx,
  };
}
