"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useAppConfig } from "./Providers";
import { Card, CopyButton, ExternalLink, Footer, Loading, Notice, Row, TopBar, short } from "./ui";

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
  const cfg = useAppConfig();
  const [s, setS] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api.get<Stats>("/api/stats").then(setS, (e) => setError(String(e.message)));
  }, []);
  if (error) return <main className="page"><TopBar /><Notice tone="error">{error}</Notice></main>;
  if (!s) return <Loading label="Loading stats…" />;

  const addr = (a: string) => (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
      {s.explorer ? <ExternalLink href={`${s.explorer}/address/${a}`}>{short(a)}</ExternalLink> : <code>{short(a)}</code>}
      <CopyButton value={a} label="Copy address" />
    </span>
  );

  return (
    <main className="page">
      <TopBar network={cfg.chainName} />
      <Card className="hero">
        <p className="eyebrow">QIEPay traction</p>
        <h1>Live numbers</h1>
        <p className="hero-sub">Payment numbers come from PayRouter and ClaimEscrow events on {cfg.chainName}. Anyone can check them on the explorer.</p>
      </Card>
      <div className="stats">
        <Stat n={s.linkedUsers} label="QIE IDs linked" accent />
        <Stat n={s.linkedViaClaim} label="Joined by claiming" accent />
        <Stat n={s.payments} label="Payments" />
        <Stat n={s.uniquePayers} label="Paying wallets" />
        <Stat n={s.activeGroups} label="Active groups" />
        <Stat n={s.claimRate === null ? "–" : `${Math.round(s.claimRate * 100)}%`} label={`Claim rate · ${s.claims}/${s.escrowDeposits}`} />
      </div>
      <Card title="Volume">
        {s.volume.length === 0 ? <p className="muted small">No payments yet.</p> : null}
        {s.volume.map((v) => (
          <Row key={v.token} label={`${v.token} · ${v.count} payment${v.count === 1 ? "" : "s"}`}>
            <strong>{v.amount}</strong>
          </Row>
        ))}
      </Card>
      <Card title="Verified contracts">
        <Row label="PayRouter">{addr(s.contracts.router)}</Row>
        <Row label="ClaimEscrow">{addr(s.contracts.escrow)}</Row>
      </Card>
      <Footer />
    </main>
  );
}

function Stat({ n, label, accent }: { n: number | string; label: string; accent?: boolean }) {
  return (
    <div className={`stat ${accent ? "stat-accent" : ""}`}>
      <div className="stat-n">{n}</div>
      <div className="stat-label">{label}</div>
    </div>
  );
}
