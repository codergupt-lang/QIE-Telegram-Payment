import type { Address } from "viem";

export const CLAIM_TYPES = {
  Claim: [
    { name: "depositId", type: "uint256" },
    { name: "recipient", type: "address" },
    { name: "deadline", type: "uint256" },
  ],
} as const;

export function claimDomain(chainId: number, escrow: Address) {
  return { name: "QIEPay ClaimEscrow", version: "1", chainId, verifyingContract: escrow } as const;
}

export const PAYMENT_KIND = { pay: 0, tip: 1, split: 2, request: 3, escrow: 4 } as const;
export type PaymentKindName = keyof typeof PAYMENT_KIND;
