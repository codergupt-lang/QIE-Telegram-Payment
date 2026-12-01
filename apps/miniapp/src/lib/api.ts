import type { Address, Hex } from "viem";
import { authHeaders } from "./telegram";

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { ...(init.body ? { "content-type": "application/json" } : {}), ...authHeaders(), ...(init.headers ?? {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(body.error ?? `Request failed (${res.status})`, res.status);
  return body as T;
}

export const api = {
  get: <T>(path: string) => call<T>(path),
  post: <T>(path: string, body: unknown = {}) => call<T>(path, { method: "POST", body: JSON.stringify(body) }),
};

export interface Token {
  symbol: string;
  name: string;
  address: Address;
  decimals: number;
}

export interface AppConfig {
  chainId: number;
  chainName: string;
  rpcUrl: string;
  rpcUrls: string[];
  explorer: string | null;
  router: Address;
  escrow: Address;
  tokens: Token[];
  walletConnectProjectId: string;
  getQieIdUrl: string;
  botUsername: string;
  miniAppShortName: string | null;
  claimWindowDays: number;
  lowTrustScore: number;
  escrowLimits: { symbol: string; maxPerDeposit: string; dailyClaimLimit: string }[];
  publicUrl: string;
}

export interface Breakdown {
  factors: { factor: string; label: string; weight: number; points: number }[];
  penalty: number;
  understated: boolean;
}

export interface Trust {
  score: number | null;
  tier: string | null;
  penalty: number;
  verified: boolean;
  warning: string | null;
}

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
  kind: "pay" | "tip" | "split" | "request";
  status: "open" | "paid" | "escrowed" | "claimed" | "refunded" | "cancelled";
  chainId: number;
  router: Address;
  token: { symbol: string; address: Address; decimals: number };
  amount: string;
  memo: string;
  creator: string;
  recipient: { label: string; name: string | null; address: string | null; username: string | null };
  route: "direct" | "escrow";
  trust: Trust | null;
  ownerChanged: boolean;
  call: PlannedCall | null;
  shares?: { username: string; amount: string; paid: boolean; mine: boolean; call: PlannedCall | null }[];
  paidTx: string | null;
  claimWindowDays: number;
}

export interface Link {
  name: string;
  address: Address;
}

export interface Claim {
  depositId: string;
  token: { symbol: string; address: Address; decimals: number };
  amount: string;
  amountText: string;
  from: string;
  memo: string;
  chat: string | null;
  expiry: string;
  expired: boolean;
}

export interface ClaimApproval {
  escrow: Address;
  depositId: string;
  recipient: Address;
  name: string;
  deadline: string;
  signature: Hex;
  txHash: Hex | null;
}
