import { createConfig, fallback, http, type Config } from "wagmi";
import { injected, walletConnect } from "wagmi/connectors";
import { defineChain } from "viem";
import type { AppConfig } from "./api";

export function chainFrom(cfg: AppConfig) {
  return defineChain({
    id: cfg.chainId,
    name: cfg.chainName,
    nativeCurrency: { name: "QIE", symbol: "QIE", decimals: 18 },
    rpcUrls: { default: { http: cfg.rpcUrls?.length ? cfg.rpcUrls : [cfg.rpcUrl] } },
    blockExplorers: cfg.explorer ? { default: { name: "QIE Explorer", url: cfg.explorer } } : undefined,
  });
}

export function wagmiConfig(cfg: AppConfig): Config {
  const chain = chainFrom(cfg);
  const connectors = [injected({ shimDisconnect: true })];
  if (cfg.walletConnectProjectId) {
    connectors.push(
      walletConnect({
        projectId: cfg.walletConnectProjectId,
        showQrModal: true,
        metadata: {
          name: "QIEPay",
          description: "Pay anyone in Telegram by QIE ID or @handle",
          url: cfg.publicUrl,
          icons: [`${cfg.publicUrl.replace(/\/$/, "")}/icon.png`],
        },
      }) as unknown as ReturnType<typeof injected>,
    );
  }
  return createConfig({
    chains: [chain],
    connectors,
    transports: { [chain.id]: fallback((cfg.rpcUrls?.length ? cfg.rpcUrls : [cfg.rpcUrl]).map((u) => http(u))) },
    ssr: false,
  });
}
