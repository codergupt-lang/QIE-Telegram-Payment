import { isAddress, type Address } from "viem";
import { parseAmount } from "./amount.js";
import { normalizeQieName } from "./link.js";
import { normalizeUsername } from "./refs.js";
import { findToken, type Token } from "./tokens.js";

export type Target =
  | { kind: "name"; name: string }
  | { kind: "handle"; username: string }
  | { kind: "address"; address: Address };

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

export interface AmountSpec {
  token: Token;
  amount: bigint;
}

export interface PayCommand extends AmountSpec {
  target: Target;
  memo: string;
}
export interface TipCommand extends AmountSpec {
  memo: string;
}
export interface RequestCommand extends AmountSpec {
  memo: string;
}
export interface SplitCommand extends AmountSpec {
  participants: string[]; // normalised usernames, without @
  memo: string;
}

export const MAX_MEMO = 140;
const HANDLE = /^@[A-Za-z0-9_]{4,32}$/;

export const USAGE = {
  pay: "/pay yourname.qie 10 QIE dinner  or  /pay @friend 5 USDT",
  tip: "Reply to a message with /tip 2  (or /tip 2 USDT thanks!)",
  split: "/split 1200 QIE @a @b @c goa villa",
  request: "/request 50 USDT for the tickets",
};

function words(text: string): string[] {
  return text.trim().split(/\s+/).filter(Boolean);
}

/** Reads "<amount> [token]" from the front of `args`. Default token is QIE. */
function takeAmount(chainId: number, args: string[]): Parsed<AmountSpec & { rest: string[] }> {
  const [amountStr, maybeToken, ...rest] = args;
  if (!amountStr) return { ok: false, error: "Missing amount." };
  let token = maybeToken ? findToken(chainId, maybeToken) : undefined;
  let remaining = rest;
  if (!token) {
    token = findToken(chainId, "QIE")!;
    remaining = maybeToken ? [maybeToken, ...rest] : rest;
  }
  const amount = parseAmount(amountStr, token.decimals);
  if (amount === null) {
    return { ok: false, error: `"${amountStr}" is not a valid ${token.symbol} amount.` };
  }
  return { ok: true, value: { token, amount, rest: remaining } };
}

function memoFrom(rest: string[]): Parsed<string> {
  const memo = rest.join(" ").trim();
  if (new TextEncoder().encode(memo).length > MAX_MEMO) return { ok: false, error: `Memo is too long (max ${MAX_MEMO} bytes).` };
  return { ok: true, value: memo };
}

export function parseTarget(input: string): Target | null {
  if (input.startsWith("@")) return HANDLE.test(input) ? { kind: "handle", username: normalizeUsername(input) } : null;
  if (isAddress(input)) return { kind: "address", address: input };
  const name = normalizeQieName(input);
  return name ? { kind: "name", name } : null;
}

export function parsePay(chainId: number, argText: string): Parsed<PayCommand> {
  const [targetStr, ...args] = words(argText);
  if (!targetStr) return { ok: false, error: `Who should I pay? ${USAGE.pay}` };
  const target = parseTarget(targetStr);
  if (!target) return { ok: false, error: `"${targetStr}" is not a QIE ID, @handle or wallet address.` };
  const amt = takeAmount(chainId, args);
  if (!amt.ok) return amt;
  const memo = memoFrom(amt.value.rest);
  if (!memo.ok) return memo;
  return { ok: true, value: { target, token: amt.value.token, amount: amt.value.amount, memo: memo.value } };
}

export function parseTip(chainId: number, argText: string): Parsed<TipCommand> {
  const amt = takeAmount(chainId, words(argText));
  if (!amt.ok) return amt;
  const memo = memoFrom(amt.value.rest);
  if (!memo.ok) return memo;
  return { ok: true, value: { token: amt.value.token, amount: amt.value.amount, memo: memo.value } };
}

export const parseRequest: (chainId: number, argText: string) => Parsed<RequestCommand> = parseTip;

export function parseSplit(chainId: number, argText: string): Parsed<SplitCommand> {
  const amt = takeAmount(chainId, words(argText));
  if (!amt.ok) return amt;
  const participants: string[] = [];
  const memoWords: string[] = [];
  for (const w of amt.value.rest) {
    if (w.startsWith("@")) {
      if (!HANDLE.test(w)) return { ok: false, error: `"${w}" is not a valid @handle.` };
      const u = normalizeUsername(w);
      if (!participants.includes(u)) participants.push(u);
    } else {
      memoWords.push(w);
    }
  }
  if (participants.length === 0) return { ok: false, error: `Who is splitting? ${USAGE.split}` };
  if (participants.length > 20) return { ok: false, error: "A split can have at most 20 people." };
  const memo = memoFrom(memoWords);
  if (!memo.ok) return memo;
  return {
    ok: true,
    value: { token: amt.value.token, amount: amt.value.amount, participants, memo: memo.value },
  };
}

/**
 * Equal shares for a split. The organiser counts as one of the people sharing the cost
 * (they paid the bill), so each participant owes total / (participants + 1), rounded down.
 * The organiser absorbs the rounding remainder.
 */
export function splitShares(total: bigint, participantCount: number): bigint {
  return total / BigInt(participantCount + 1);
}
