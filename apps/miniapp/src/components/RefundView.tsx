"use client";

import { useCallback, useEffect, useState } from "react";
import type { Address } from "viem";
import { claimEscrowAbi } from "@qiepay/shared";
import { api } from "@/lib/api";
import { useAppConfig } from "./Providers";
import { WalletGate, useChainClients } from "./Wallet";
import { Button, Notice, Panel, Spinner, errorText } from "./ui";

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
  return (
    <main className="page">
      <header className="hero">
        <p className="eyebrow">Escrow</p>
        <h1>Your unclaimed payments</h1>
        <p className="muted">Payments to @handles that weren't claimed in time can be taken back here.</p>
      </header>
      <WalletGate purpose="see payments you sent">{(address) => <SentList address={address} />}</WalletGate>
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

  if (!items) return <Spinner />;
  if (items.length === 0) return <Notice tone="info">This wallet hasn't sent any escrowed payments.</Notice>;

  const statusText = (s: Sent) =>
    s.status === "claimed" ? "Claimed ✓" : s.status === "refunded" ? "Refunded" : s.refundable ? "Unclaimed" : `Claimable until ${new Date(s.expiry).toLocaleDateString()}`;

  return (
    <Panel>
      {items.map((s) => (
        <div key={s.depositId} className="row">
          <span className="row-label">
            {s.amountText} to {s.to}
            <br />
            <span className="small muted">{statusText(s)}</span>
          </span>
          {s.refundable ? (
            <Button
              variant="secondary"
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
      {error ? <Notice tone="error">{error}</Notice> : null}
    </Panel>
  );
}
