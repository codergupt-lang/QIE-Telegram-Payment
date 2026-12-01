import {
  createPublicClient, createWalletClient, fallback, http, type Address, type Hex, type PublicClient, type WalletClient,
  type Account, type Chain,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { CLAIM_TYPES, claimDomain, claimEscrowAbi, getChain } from "@qiepay/shared";
import type { Config } from "./config.js";

export interface Chainish {
  chain: Chain;
  publicClient: PublicClient;
  router: Address;
  escrow: Address;
  signClaim(depositId: bigint, recipient: Address, deadline: bigint): Promise<Hex>;
  /** Submits a claim on the user's behalf so new users without gas can still claim. */
  relayClaim(depositId: bigint, recipient: Address, deadline: bigint, signature: Hex): Promise<Hex>;
  depositStatus(depositId: bigint): Promise<number>;
}

export function localChain(chainId: number, rpcUrl: string): Chain {
  return {
    id: chainId,
    name: `Local ${chainId}`,
    nativeCurrency: { name: "QIE", symbol: "QIE", decimals: 18 },
    rpcUrls: { default: { http: [rpcUrl] } },
  };
}

/** RPC_URL (if set) first, then the chain's public nodes, without duplicates. */
export function rpcUrls(config: Pick<Config, "RPC_URL">, chain: Chain): string[] {
  return [...new Set([...(config.RPC_URL ? [config.RPC_URL] : []), ...chain.rpcUrls.default.http])];
}

export function createChain(config: Config): Chainish {
  let chain: Chain;
  try {
    chain = getChain(config.CHAIN_ID);
  } catch {
    if (!config.RPC_URL) throw new Error(`RPC_URL is required for chain ${config.CHAIN_ID}`);
    chain = localChain(config.CHAIN_ID, config.RPC_URL);
  }
  const urls = rpcUrls(config, chain);
  // Try each node in turn; a node that errors or times out is skipped for the next one.
  const transport = fallback(urls.map((u) => http(u, { retryCount: 1, timeout: 12_000 })), { retryCount: 2 });
  const publicClient = createPublicClient({ chain, transport }) as PublicClient;
  const signer: Account = privateKeyToAccount(config.CLAIM_SIGNER_PRIVATE_KEY);
  const wallet: WalletClient = createWalletClient({ chain, transport, account: signer });
  const escrow = config.CLAIM_ESCROW_ADDRESS;

  return {
    chain,
    publicClient,
    router: config.PAY_ROUTER_ADDRESS,
    escrow,
    signClaim: (depositId, recipient, deadline) =>
      wallet.signTypedData({
        account: signer,
        domain: claimDomain(chain.id, escrow),
        types: CLAIM_TYPES,
        primaryType: "Claim",
        message: { depositId, recipient, deadline },
      }),
    relayClaim: async (depositId, recipient, deadline, signature) => {
      const { request } = await publicClient.simulateContract({
        account: signer,
        address: escrow,
        abi: claimEscrowAbi,
        functionName: "claim",
        args: [depositId, recipient, deadline, signature],
      });
      return wallet.writeContract(request);
    },
    depositStatus: async (depositId) => {
      const d = await publicClient.readContract({
        address: escrow,
        abi: claimEscrowAbi,
        functionName: "getDeposit",
        args: [depositId],
      });
      return d.status;
    },
  };
}
