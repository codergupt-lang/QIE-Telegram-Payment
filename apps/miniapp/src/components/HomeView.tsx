"use client";

import { useEffect, useState } from "react";
import { api, type Claim, type Link, type Trust } from "@/lib/api";
import { isSignedIn, tg } from "@/lib/telegram";
import { useAppConfig } from "./Providers";
import { LinkView } from "./LinkView";
import { Card, Footer, Icon, Notice, Person, Spinner, TopBar, TrustPanel, type IconName } from "./ui";

const HOW: { icon: IconName; title: string; cmd: string; body: string }[] = [
  { icon: "send", title: "Pay a QIE ID", cmd: "/pay yourname.qie 10 QIE", body: "Posts a payment card. Tap Pay and sign in your wallet." },
  { icon: "link", title: "Pay an @handle", cmd: "/pay @friend 5 USDT", body: "No QIE ID yet? They claim it with one. Unclaimed money returns to you after 14 days." },
  { icon: "gift", title: "Tip a message", cmd: "/tip 2", body: "Reply to any message to tip its author." },
  { icon: "receipt", title: "Split a bill", cmd: "/split 1200 @a @b @c", body: "Everyone pays their share; the card ticks them off." },
  { icon: "hand", title: "Request money", cmd: "/request 50 USDT", body: "Anyone in the group can pay you from the card." },
];

export function HomeView({ go }: { go: (param: string) => void }) {
  const cfg = useAppConfig();
  const [me, setMe] = useState<{ link: Link | null; trust: Trust | null } | null>(null);
  const [claims, setClaims] = useState<Claim[]>([]);
  const signedIn = isSignedIn();

  useEffect(() => {
    if (!signedIn) return;
    api.get<{ link: Link | null; trust: Trust | null }>("/api/me").then(setMe, () => setMe({ link: null, trust: null }));
    api.get<{ claims: Claim[] }>("/api/claims").then((r) => setClaims(r.claims), () => {});
  }, [signedIn]);

  const name = tg()?.initDataUnsafe.user?.first_name;

  return (
    <main className="page">
      <TopBar network={cfg.chainName} />

      <Card className="hero">
        <p className="eyebrow">{name ? `Hi ${name}` : "QIEPay"}</p>
        <h1>Pay anyone in your Telegram groups</h1>
        <p className="hero-sub">By QIE ID or @handle, with a trust check before every payment.</p>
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
          {me.trust && !me.trust.verified ? (
            <p className="muted small">Complete QIE Pass verification to show the Verified badge on your payment cards.</p>
          ) : null}
        </Card>
      ) : null}

      {signedIn ? (
        me?.link ? (
          <details className="card manual">
            <summary>Link a different QIE ID</summary>
            <div style={{ display: "flex", flexDirection: "column", gap: 14, marginTop: 14 }}>
              <LinkView />
            </div>
          </details>
        ) : me ? (
          <>
            <Card title="Link your QIE ID">
              <p className="muted small">Link once and anyone can pay your @handle straight to your QIE ID.</p>
            </Card>
            <LinkView />
          </>
        ) : null
      ) : (
        <Notice tone="info">Open QIEPay from the Telegram bot to link your QIE ID and claim payments.</Notice>
      )}

      <Card title="How it works">
        <ul className="how">
          {HOW.map((h) => (
            <li key={h.title}>
              <span className="how-icon"><Icon name={h.icon} size={16} /></span>
              <span className="how-text">
                <strong>{h.title}</strong>
                <span><span className="cmd">{h.cmd}</span></span>
                <span>{h.body}</span>
              </span>
            </li>
          ))}
        </ul>
      </Card>

      <Card>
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

      <Footer />
    </main>
  );
}
