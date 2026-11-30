"use client";

import { useState, type ReactNode } from "react";
import { useAccount, useConfig, useConnect, useDisconnect } from "wagmi";
import { getPublicClient, getWalletClient, switchChain } from "wagmi/actions";
import type { Address } from "viem";
import { useAppConfig } from "./Providers";
import { Button, Notice, Panel, errorText, short } from "./ui";
import { OpenInBrowser } from "./OpenInBrowser";

/** Renders children once a wallet is connected; otherwise shows the ways to connect. */
export function WalletGate({ children, purpose }: { children: (address: Address) => ReactNode; purpose: string }) {
  const { address, isConnected, connector } = useAccount();
  const { connectors, connectAsync, isPending } = useConnect();
  const { disconnect } = useDisconnect();
  const [error, setError] = useState<string | null>(null);
  const cfg = useAppConfig();

  if (isConnected && address) {
    return (
      <>
        <div className="wallet-bar">
          <span>
            {connector?.name ?? "Wallet"} · <code>{short(address)}</code>
          </span>
          <button className="link-btn" onClick={() => disconnect()}>
            Disconnect
          </button>
        </div>
        {children(address)}
      </>
    );
  }

  // EIP-6963 discovery lists installed wallets (QIE Wallet, MetaMask, ...); keep WalletConnect last.
  const injectedFound = connectors.filter((c) => c.type === "injected" && c.id !== "injected");
  const list = [
    ...injectedFound,
    ...connectors.filter((c) => c.id === "injected" && injectedFound.length === 0 && typeof window !== "undefined" && "ethereum" in window),
    ...connectors.filter((c) => c.type === "walletConnect"),
  ];

  return (
    <Panel title="Connect your wallet">
      <p className="muted">Connect a wallet on {cfg.chainName} to {purpose}.</p>
      {list.map((c) => (
        <Button
          key={c.uid}
          variant="secondary"
          busy={isPending}
          onClick={async () => {
            setError(null);
            try {
              await connectAsync({ connector: c, chainId: cfg.chainId });
            } catch (e) {
              setError(errorText(e));
            }
          }}
        >
          {c.type === "walletConnect" ? "WalletConnect (MetaMask mobile and others)" : c.name}
        </Button>
      ))}
      {list.length === 0 ? (
        <Notice tone="info">No wallet found here. Open QIEPay in a browser that has your wallet.</Notice>
      ) : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
      <OpenInBrowser />
    </Panel>
  );
}

/** Wallet + public client on the QIE chain, switching (or adding) the network first if needed. */
export function useChainClients() {
  const wagmi = useConfig();
  const cfg = useAppConfig();
  const { chainId } = useAccount();
  return async () => {
    if (chainId !== cfg.chainId) await switchChain(wagmi, { chainId: cfg.chainId });
    const wallet = await getWalletClient(wagmi, { chainId: cfg.chainId });
    const pub = getPublicClient(wagmi, { chainId: cfg.chainId });
    if (!pub) throw new Error("No RPC for this chain");
    return { wallet, pub, account: wallet.account.address };
  };
}
