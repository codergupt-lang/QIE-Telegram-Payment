import { zeroAddress, type Address } from "viem";

export interface Token {
  symbol: string; // what users type and see
  name: string;
  address: Address; // zeroAddress = native QIE
  decimals: number;
  aliases?: string[];
}

export const NATIVE: Address = zeroAddress;

/** Tokens on QIE mainnet (chain 1990). Addresses and decimals were checked on-chain. */
const mainnetTokens: Token[] = [
  { symbol: "QIE", name: "QIE", address: zeroAddress, decimals: 18 },
  {
    symbol: "USDT",
    name: "Bridged USDT (wUSDT.eth)",
    address: "0xCB7bBC584475dce754a918ccD92FF6E0211f3CEE",
    decimals: 6,
    aliases: ["WUSDT", "WUSDT.ETH"],
  },
  {
    symbol: "USDC",
    name: "Bridged USDC (wUSDC.eth)",
    address: "0x0e93FAcc0a2cfD418403f3AD3EEfB5C8b2dfAec7",
    decimals: 6,
    aliases: ["WUSDC", "WUSDC.ETH"],
  },
  { symbol: "QUSDC", name: "QUSDC", address: "0x3F43DA82eC9A4f5285F10FaF1F26EcA7319E5DA5", decimals: 6 },
];

/** QIE testnet has no stablecoins; only native QIE. */
const testnetTokens: Token[] = [{ symbol: "QIE", name: "QIE", address: zeroAddress, decimals: 18 }];

export function tokensFor(chainId: number): Token[] {
  if (chainId === 1990) return mainnetTokens;
  if (chainId === 1983) return testnetTokens;
  // Local dev chains: native only unless the app registers extra tokens.
  return testnetTokens;
}

export function findToken(chainId: number, symbolOrAddress: string): Token | undefined {
  const q = symbolOrAddress.trim().toUpperCase();
  return tokensFor(chainId).find(
    (t) => t.symbol === q || t.address.toUpperCase() === q || t.aliases?.includes(q),
  );
}

export function tokenByAddress(chainId: number, address: string): Token | undefined {
  return tokensFor(chainId).find((t) => t.address.toLowerCase() === address.toLowerCase());
}
