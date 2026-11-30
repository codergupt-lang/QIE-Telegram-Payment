import { keccak256, toBytes, type Hex } from "viem";

/** On-chain `ref` for a payment card. Links a PayRouter event back to the Telegram card. */
export function cardRef(cardId: string): Hex {
  return keccak256(toBytes(`qiepay:card:${cardId}`));
}

/** `ref` for one participant's share of a split card. The split's `splitId` is the card ref. */
export function shareRef(cardId: string, telegramUserId: number | string): Hex {
  return keccak256(toBytes(`qiepay:card:${cardId}:user:${telegramUserId}`));
}

/** ClaimEscrow `recipientRef` when the recipient's numeric Telegram id is known. */
export function recipientRefForUserId(telegramUserId: number | string): Hex {
  return keccak256(toBytes(`qiepay:tg:id:${telegramUserId}`));
}

/** ClaimEscrow `recipientRef` when only the @username is known. */
export function recipientRefForUsername(username: string): Hex {
  return keccak256(toBytes(`qiepay:tg:username:${normalizeUsername(username)}`));
}

export function normalizeUsername(username: string): string {
  return username.trim().replace(/^@/, "").toLowerCase();
}
