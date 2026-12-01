import { defineChain } from "viem";

export const qieMainnet = defineChain({
  id: 1990,
  name: "QIE Mainnet",
  nativeCurrency: { name: "QIE", symbol: "QIE", decimals: 18 },
  rpcUrls: {
    // QIE's five public nodes. Clients fail over between them, so one node going down isn't an outage.
    default: {
      http: [
        "https://rpc5mainnet.qie.digital",
        "https://rpc1mainnet.qie.digital",
        "https://rpc2mainnet.qie.digital",
        "https://rpc3mainnet.qie.digital",
        "https://rpc4mainnet.qie.digital",
      ],
    },
  },
  blockExplorers: { default: { name: "QIE Explorer", url: "https://mainnet.qie.digital" } },
});

export const qieTestnet = defineChain({
  id: 1983,
  name: "QIE Testnet",
  nativeCurrency: { name: "QIE", symbol: "QIE", decimals: 18 },
  rpcUrls: {
    default: { http: ["https://rpc5testnet.qie.digital", "https://rpc4testnet.qie.digital"] },
  },
  blockExplorers: { default: { name: "QIE Testnet Explorer", url: "https://testnet.qie.digital" } },
  testnet: true,
});

export const chains = { [qieMainnet.id]: qieMainnet, [qieTestnet.id]: qieTestnet } as const;

export function getChain(chainId: number) {
  const chain = chains[chainId as keyof typeof chains];
  if (!chain) throw new Error(`Unsupported chain id ${chainId}`);
  return chain;
}

export function txUrl(chainId: number, hash: string) {
  return `${getChain(chainId).blockExplorers.default.url}/tx/${hash}`;
}

export function addressUrl(chainId: number, address: string) {
  return `${getChain(chainId).blockExplorers.default.url}/address/${address}`;
}
