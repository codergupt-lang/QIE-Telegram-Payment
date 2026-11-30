"use client";

import { useState, type ReactNode } from "react";
import { useAccount, useConfig, useConnect, useDisconnect } from "wagmi";
import { getPublicClient, getWalletClient, switchChain } from "wagmi/actions";
import type { Address } from "viem";
import { useAppConfig } from "./Providers";
import { Card, Icon, Notice, Spinner, errorText, short } from "./ui";
import { OpenInBrowser } from "./OpenInBrowser";
import { tg } from "@/lib/telegram";

/** Renders children once a wallet is connected; otherwise shows the ways to connect. */
export function WalletGate({ children, purpose }: { children: (address: Address) => ReactNode; purpose: string }) {
  const { address, isConnected, connector } = useAccount();
  const { connectors, connectAsync } = useConnect();
  const { disconnect } = useDisconnect();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cfg = useAppConfig();

  if (isConnected && address) {
    return (
      <>
        <Card>
          <div className="wallet-bar">
            <div className="person">
              {connector?.icon ? (
                <img src={connector.icon} alt="" width={32} height={32} style={{ borderRadius: 8 }} />
              ) : (
                <span className="option-icon" style={{ width: 32, height: 32, display: "grid", placeItems: "center", borderRadius: 8, background: "var(--surface-2)" }}>
                  <Icon name="wallet" />
                </span>
              )}
              <div>
                <div className="list-title">{connector?.name ?? "Wallet"}</div>
                <div className="person-sub mono">{short(address)}</div>
              </div>
            </div>
            <button className="link-btn small" onClick={() => disconnect()}>
              Disconnect
            </button>
          </div>
        </Card>
        {children(address)}
      </>
    );
  }

  // EIP-6963 discovery lists installed wallets (QIE Wallet, MetaMask, ...); WalletConnect goes last.
  const discovered = connectors.filter((c) => c.type === "injected" && c.id !== "injected");
  const options = [
    ...discovered,
    ...connectors.filter(
      (c) => c.id === "injected" && discovered.length === 0 && typeof window !== "undefined" && "ethereum" in window,
    ),
    ...connectors.filter((c) => c.type === "walletConnect"),
  ];

  return (
    <Card title="Connect a wallet">
      <p className="muted small">
        Connect a wallet on {cfg.chainName} to {purpose}. QIEPay never holds your funds.
      </p>
      {options.map((c) => (
        <button
          key={c.uid}
          className="option"
          disabled={pending !== null}
          onClick={async () => {
            setError(null);
            setPending(c.uid);
            try {
              await connectAsync({ connector: c, chainId: cfg.chainId });
            } catch (e) {
              setError(errorText(e));
            } finally {
              setPending(null);
            }
          }}
        >
          {c.icon ? <img src={c.icon} alt="" /> : <span className="option-icon"><Icon name="wallet" /></span>}
          <span>{c.type === "walletConnect" ? "WalletConnect" : c.name}</span>
          <span className="chev">{pending === c.uid ? <Spinner /> : <Icon name="chevron" />}</span>
        </button>
      ))}
      {options.length === 0 ? (
        <Notice tone="info">
          {tg()
            ? "No wallet is available inside Telegram. Open this page in QIE Wallet or a browser with your wallet."
            : "No wallet found in this browser. Open this page in QIE Wallet's browser, or install a wallet extension."}
        </Notice>
      ) : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
      <OpenInBrowser prominent={options.length === 0} />
    </Card>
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
