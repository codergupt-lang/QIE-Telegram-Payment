"use client";

import { useCallback, useEffect, useState } from "react";
import type { Address } from "viem";
import { claimEscrowAbi } from "@qiepay/shared";
import { api } from "@/lib/api";
import { useAppConfig } from "./Providers";
import { WalletGate, useChainClients } from "./Wallet";
import { Button, Card, Footer, Icon, Notice, Spinner, TopBar, errorText } from "./ui";

interface Sent {
  depositId: string;
  to: string;
  amountText: string;
  status: "open" | "claimed" | "refunded";
  expiry: string;
  refundable: boolean;
}

/** Lets a sender take back escrowed payments nobody claimed in time. */
export function RefundView() {
  const cfg = useAppConfig();
  return (
    <main className="page">
      <TopBar network={cfg.chainName} />
      <Card className="hero">
        <p className="eyebrow"><Icon name="undo" size={15} /> Escrow</p>
        <h1>Unclaimed payments</h1>
        <p className="hero-sub">Payments to @handles that weren't claimed within {cfg.claimWindowDays} days can be taken back here.</p>
      </Card>
      <WalletGate purpose="see payments you sent">{(address) => <SentList address={address} />}</WalletGate>
      <Footer />
    </main>
  );
}

function SentList({ address }: { address: Address }) {
  const cfg = useAppConfig();
  const clients = useChainClients();
  const [items, setItems] = useState<Sent[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api.get<{ deposits: Sent[] }>(`/api/deposits/sent/${address}`).then((r) => setItems(r.deposits), (e) => setError(errorText(e)));
  }, [address]);
  useEffect(load, [load]);

  if (!items) return <Card><Spinner /></Card>;
  if (items.length === 0) return <Notice tone="info">This wallet hasn't sent any payments into escrow.</Notice>;

  const statusText = (s: Sent) =>
    s.status === "claimed"
      ? "Claimed"
      : s.status === "refunded"
        ? "Refunded to you"
        : s.refundable
          ? "Not claimed in time"
          : `Claimable until ${new Date(s.expiry).toLocaleDateString(undefined, { day: "numeric", month: "short" })}`;

  return (
    <Card title="Sent into escrow">
      <div className="list">
        {items.map((s) => (
          <div key={s.depositId} className="list-item">
            <div className="list-main">
              <div className="list-title">{s.amountText} to {s.to}</div>
              <div className="list-sub" style={s.status === "claimed" ? { color: "var(--ok)" } : undefined}>{statusText(s)}</div>
            </div>
            {s.refundable ? (
              <Button
                variant="secondary"
                size="sm"
                busy={busy === s.depositId}
                onClick={async () => {
                  setBusy(s.depositId);
                  setError(null);
                  try {
                    const { wallet, pub, account } = await clients();
                    const h = await wallet.writeContract({
                      address: cfg.escrow, abi: claimEscrowAbi, functionName: "refund", args: [BigInt(s.depositId)],
                      chain: wallet.chain, account,
                    });
                    void api.post("/api/tx", { hash: h }).catch(() => {});
                    await pub.waitForTransactionReceipt({ hash: h });
                    setTimeout(load, 1500);
                  } catch (e) {
                    setError(errorText(e));
                  } finally {
                    setBusy(null);
                  }
                }}
              >
                Take back
              </Button>
            ) : null}
          </div>
        ))}
      </div>
      {error ? <Notice tone="error">{error}</Notice> : null}
    </Card>
  );
}
