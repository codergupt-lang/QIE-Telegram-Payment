"use client";

import { useEffect, useState } from "react";
import { api, type Claim, type Link, type Trust } from "@/lib/api";
import { isSignedIn, tg } from "@/lib/telegram";
import { LinkView } from "./LinkView";
import { Notice, Panel, Row, Spinner, TrustBadge } from "./ui";

export function HomeView({ go }: { go: (param: string) => void }) {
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
      <header className="hero">
        <p className="eyebrow">QIEPay</p>
        <h1>{name ? `Hi ${name}` : "Pay anyone on Telegram"}</h1>
        <p className="muted">Send crypto by QIE ID or @handle, right inside your group chats. You always sign in your own wallet.</p>
      </header>

      {claims.length > 0 ? (
        <Panel title="Waiting for you">
          {claims.map((c) => (
            <button key={c.depositId} className="claim-row" onClick={() => go(`k_${c.depositId}`)}>
              <span>
                <strong>{c.amountText}</strong> from {c.from}
              </span>
              <span>Claim →</span>
            </button>
          ))}
        </Panel>
      ) : null}

      {signedIn && me === null ? <Spinner /> : null}
      {me?.link ? (
        <Panel title="Your QIE ID">
          <Row label="Name"><strong>{me.link.name}</strong></Row>
          <TrustBadge trust={me.trust} />
          {me.trust && !me.trust.verified ? (
            <p className="muted small">Complete QIE Pass verification to get the Verified badge on your payment cards.</p>
          ) : null}
        </Panel>
      ) : null}

      {signedIn ? (
        <Panel title={me?.link ? "Change your QIE ID" : "Link your QIE ID"}>
          <LinkView />
        </Panel>
      ) : (
        <Notice tone="info">Open QIEPay from the Telegram bot to link your QIE ID and claim payments.</Notice>
      )}

      <Panel title="How it works">
        <ul className="howto">
          <li><code>/pay alex.qie 10 QIE dinner</code> posts a payment card. Tap Pay and sign.</li>
          <li><code>/pay @rahul 5 USDT</code> works even if Rahul has no QIE ID yet. He claims it with a free one.</li>
          <li>Reply with <code>/tip 2</code> to tip someone's message.</li>
          <li><code>/split 1200 @a @b @c villa</code> splits a bill and ticks people off as they pay.</li>
          <li><code>/request 50 USDT</code> lets anyone in the group pay you.</li>
        </ul>
      </Panel>
      <p className="center small">
        <button className="link-btn" onClick={() => go("refund")}>Take back unclaimed payments</button>
        {" · "}
        <a href="/stats">Stats</a>
      </p>
    </main>
  );
}
