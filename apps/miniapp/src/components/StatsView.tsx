"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { ExternalLink, Notice, Panel, Row, Spinner } from "./ui";

interface Stats {
  linkedUsers: number;
  linkedViaClaim: number;
  payments: number;
  uniquePayers: number;
  activeGroups: number;
  escrowDeposits: number;
  claims: number;
  refunds: number;
  claimRate: number | null;
  volume: { token: string; amount: string; count: number }[];
  contracts: { router: string; escrow: string };
  explorer: string | null;
}

export function StatsView() {
  const [s, setS] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api.get<Stats>("/api/stats").then(setS, (e) => setError(String(e.message)));
  }, []);
  if (error) return <Notice tone="error">{error}</Notice>;
  if (!s) return <Spinner />;
  const addr = (a: string) => (s.explorer ? <ExternalLink href={`${s.explorer}/address/${a}`}>{a}</ExternalLink> : <code>{a}</code>);
  return (
    <main className="page">
      <header className="hero">
        <p className="eyebrow">QIEPay</p>
        <h1>Traction</h1>
        <p className="muted">Payment numbers come from on-chain PayRouter and ClaimEscrow events. Check them on the explorer.</p>
      </header>
      <div className="stats">
        <Stat n={s.linkedUsers} label="Linked QIE IDs" />
        <Stat n={s.linkedViaClaim} label="Joined by claiming" />
        <Stat n={s.payments} label="Payments" />
        <Stat n={s.uniquePayers} label="Paying wallets" />
        <Stat n={s.activeGroups} label="Active groups" />
        <Stat n={s.claimRate === null ? "–" : `${Math.round(s.claimRate * 100)}%`} label={`Claim rate (${s.claims}/${s.escrowDeposits})`} />
      </div>
      <Panel title="Volume">
        {s.volume.length === 0 ? <p className="muted">No payments yet.</p> : null}
        {s.volume.map((v) => (
          <Row key={v.token} label={`${v.token} · ${v.count} payment${v.count === 1 ? "" : "s"}`}>
            <strong>{v.amount}</strong>
          </Row>
        ))}
      </Panel>
      <Panel title="Contracts">
        <Row label="PayRouter">{addr(s.contracts.router)}</Row>
        <Row label="ClaimEscrow">{addr(s.contracts.escrow)}</Row>
      </Panel>
    </main>
  );
}

function Stat({ n, label }: { n: number | string; label: string }) {
  return (
    <div className="stat">
      <div className="stat-n">{n}</div>
      <div className="stat-label">{label}</div>
    </div>
  );
}
