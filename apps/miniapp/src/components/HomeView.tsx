"use client";

import { useEffect, useState } from "react";
import { api, type Breakdown, type Claim, type Link, type Trust } from "@/lib/api";
import { FACTORS, features } from "@/lib/features";
import { isSignedIn, openExternal, tg } from "@/lib/telegram";
import { useAppConfig } from "./Providers";
import { LinkView } from "./LinkView";
import { Button, Card, Icon, Notice, Person, Spinner, TrustPanel } from "./ui";
import { Shell } from "./Site";

interface Me {
  link: Link | null;
  trust: Trust | null;
  breakdown: Breakdown | null;
}

export function HomeView({ go }: { go: (param: string) => void }) {
  const cfg = useAppConfig();
  const [me, setMe] = useState<Me | null>(null);
  const [claims, setClaims] = useState<Claim[]>([]);
  const signedIn = isSignedIn();
  const list = features({ claimWindowDays: cfg.claimWindowDays, lowTrustScore: cfg.lowTrustScore, botUsername: cfg.botUsername });

  useEffect(() => {
    if (!signedIn) return;
    api.get<Me>("/api/me").then(setMe, () => setMe({ link: null, trust: null, breakdown: null }));
    api.get<{ claims: Claim[] }>("/api/claims").then((r) => setClaims(r.claims), () => {});
  }, [signedIn]);

  const name = tg()?.initDataUnsafe.user?.first_name;

  return (
    <Shell width="wide">
      <div className="app-cols">
      <div className="app-col">
      <Card className="hero">
        <p className="eyebrow">{name ? `Hi ${name}` : "QIEPay"}</p>
        <h1>Pay anyone in your Telegram groups</h1>
        <p className="hero-sub">
          By QIE ID or @handle, with a trust check before every payment. You sign in your own wallet; QIEPay never holds
          your money.
        </p>
        {!signedIn ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 14 }}>
            <Button onClick={() => openExternal(`https://t.me/${cfg.botUsername}`)}>Open @{cfg.botUsername} in Telegram</Button>
            <Button variant="secondary" onClick={() => go("guide")}>Read the guide</Button>
          </div>
        ) : null}
      </Card>

      {claims.length > 0 ? (
        <Card title="Waiting for you">
          {claims.map((c) => (
            <button key={c.depositId} className="option" onClick={() => go(`k_${c.depositId}`)}>
              <span className="option-icon"><Icon name="gift" /></span>
              <span>
                {c.amountText}
                <span className="list-sub" style={{ display: "block", fontWeight: 500 }}>from {c.from}</span>
              </span>
              <span className="chev">Claim <Icon name="chevron" size={14} /></span>
            </button>
          ))}
        </Card>
      ) : null}

      {signedIn && me === null ? <Card><Spinner /></Card> : null}
      {me?.link ? (
        <Card title="Your QIE ID">
          <Person label={me.link.name} address={me.link.address} />
          <TrustPanel trust={me.trust} />
          {me.breakdown ? <ScoreBreakdown b={me.breakdown} /> : null}
        </Card>
      ) : null}

      {signedIn && me && !me.link ? (
        <>
          <Card title="Link your QIE ID">
            <p className="muted small">Link once and anyone can pay your @handle straight to your QIE ID.</p>
          </Card>
          <LinkView />
        </>
      ) : null}

      </div>
      <div className="app-col">
      <section className="section">
        <h2 className="section-title">What you can do</h2>
        <div className="features-grid">
          {list.map((f) => (
            <button key={f.id} className="feature-tile" onClick={() => go(`guide_${f.id}`)}>
              <span className="how-icon"><Icon name={f.icon} size={16} /></span>
              <strong>{f.title}</strong>
              <span className="small">{f.summary}</span>
            </button>
          ))}
        </div>
        <Button variant="secondary" icon="info" onClick={() => go("guide")}>
          Read the full guide
        </Button>
      </section>

      <Card>
        {me?.link ? (
          <details className="manual">
            <summary>Link a different QIE ID</summary>
            <div style={{ display: "flex", flexDirection: "column", gap: 14, marginTop: 14 }}>
              <LinkView />
            </div>
          </details>
        ) : null}
        <button className="option" onClick={() => go("refund")}>
          <span className="option-icon"><Icon name="undo" /></span>
          <span>Take back unclaimed payments</span>
          <span className="chev"><Icon name="chevron" /></span>
        </button>
        <a className="option" href="/stats" style={{ textDecoration: "none" }}>
          <span className="option-icon"><Icon name="chart" /></span>
          <span>QIEPay stats</span>
          <span className="chev"><Icon name="chevron" /></span>
        </a>
      </Card>

      {!signedIn ? null : !tg() ? (
        <Notice tone="info">You're signed in as your Telegram account in this browser for the next hour.</Notice>
      ) : null}
      </div>
      </div>
    </Shell>
  );
}

/** The user's own score, factor by factor, with how to earn the points they're missing. */
function ScoreBreakdown({ b }: { b: Breakdown }) {
  const rows = FACTORS.map((f) => {
    const got = b.factors.find((x) => x.factor === f.key);
    return { ...f, points: got?.points ?? 0, weight: got?.weight ?? f.points };
  });
  const missing = rows.filter((r) => r.points < r.weight).sort((a, b2) => b2.weight - b2.points - (a.weight - a.points));
  return (
    <details className="manual">
      <summary>How your score is made up</summary>
      <div className="breakdown" style={{ marginTop: 12 }}>
        {rows.map((r) => (
          <div key={r.key} className="bd-row">
            <span>{r.label}</span>
            <span className="bd-pts">{r.points.toFixed(r.points % 1 ? 1 : 0)} / {r.weight}</span>
            <div className="meter"><span style={{ width: `${(r.points / r.weight) * 100}%` }} /></div>
          </div>
        ))}
        {b.penalty > 0 ? (
          <div className="bd-row">
            <span>Community flags</span>
            <span className="bd-pts" style={{ color: "var(--danger)" }}>−{b.penalty}</span>
          </div>
        ) : null}
        {missing.length ? (
          <Notice tone="info">
            <strong>To raise your score:</strong>
            <ul className="bullets small" style={{ paddingLeft: 16 }}>
              {missing.slice(0, 3).map((m) => <li key={m.key}>{m.label}: {m.how}</li>)}
            </ul>
          </Notice>
        ) : null}
        {b.understated ? <p className="muted small">Some score sources were unavailable, so your score may be a little low right now.</p> : null}
      </div>
    </details>
  );
}
