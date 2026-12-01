"use client";

import { useEffect } from "react";
import { COMMANDS, FACTORS, TIERS, faqs, features, type Feature } from "@/lib/features";
import { useAppConfig } from "./Providers";
import { Shell, inTelegram } from "./Site";
import {
  CommandsCard, ContractsCard, CurrenciesCard, FactorsCard, FaqList, FeesCard, GetIdCard, SafetyCard, SAFETY, TiersCard,
  TrustIntro, WalletsCard, WarningsCard, featureCtx,
} from "./Content";
import { Card, Icon } from "./ui";

const SECTIONS = [
  { id: "features", label: "Features" },
  { id: "trust", label: "Trust scores" },
  { id: "safety", label: "Safety" },
  { id: "currencies", label: "Currencies & fees" },
  { id: "wallets", label: "Wallets" },
  { id: "commands", label: "Commands" },
  { id: "faq", label: "FAQ" },
];

function jump(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  if (el instanceof HTMLDetailsElement) el.open = true;
  el.scrollIntoView({ behavior: "smooth", block: "start" });
}

/** Everything QIEPay does, explained. `section` scrolls to a feature or section on open. */
export function GuideView({ section }: { section?: string }) {
  useEffect(() => {
    if (section) setTimeout(() => jump(section), 200);
  }, [section]);
  return inTelegram() ? <MiniAppGuide section={section} /> : <DocsGuide />;
}

// ------------------------------------------------------------------ website: documentation layout

function DocsGuide() {
  const cfg = useAppConfig();
  const ctx = featureCtx(cfg);
  const list = features(ctx);
  const groups: { title: string; ids: string[] }[] = [
    { title: "In the chat", ids: ["pay-name", "pay-handle", "tip", "split", "request"] },
    { title: "Your account", ids: ["link", "claim", "refund", "me"] },
    { title: "Trust and transparency", ids: ["trust-check", "stats"] },
  ];
  const byId = (id: string) => list.find((f) => f.id === id)!;

  return (
    <Shell width="bare">
      <div className="wrap docs">
        <nav className="docs-nav" aria-label="Docs">
          <b>Getting started</b>
          <a href="#start">Overview</a>
          {groups.map((g) => (
            <div key={g.title} style={{ display: "contents" }}>
              <b>{g.title}</b>
              {g.ids.map((id) => <a key={id} href={`#${id}`}>{byId(id).title}</a>)}
            </div>
          ))}
          <b>Reference</b>
          <a href="#trust">Trust scores</a>
          <a href="#safety">Safety</a>
          <a href="#currencies">Currencies &amp; fees</a>
          <a href="#wallets">Wallets</a>
          <a href="#commands">Commands</a>
          <a href="#faq">FAQ</a>
        </nav>

        <article className="docs-body">
          <h1 id="start">QIEPay docs</h1>
          <p className="lead">
            QIEPay lets you send QIE and stablecoins to anyone in a Telegram group by their QIE ID or @handle. You type a
            command, the bot posts a payment card with the recipient's trust check, and you sign in your own wallet.
          </p>
          <p>
            To start, add <a href={`https://t.me/${cfg.botUsername}`} target="_blank" rel="noreferrer">@{cfg.botUsername}</a> to
            a group, then run <code>/link</code> so people can pay your @handle. Everything below works from any group the bot is in.
          </p>

          {groups.map((g) => (
            <section key={g.title}>
              <h2>{g.title}</h2>
              {g.ids.map((id) => <DocFeature key={id} f={byId(id)} />)}
            </section>
          ))}

          <h2 id="trust">Trust scores</h2>
          <p>
            Every QIE wallet has a trust score from 0 to 100, calculated by QIE's reputation service from its on-chain history.
            QIEPay shows it on every card. A <strong>Verified QIE ID</strong> badge means the owner completed identity
            verification with QIE ID.
          </p>
          <h3>Tiers</h3>
          <div className="table-scroll">
            <table>
              <thead><tr><th>Tier</th><th>Score</th></tr></thead>
              <tbody>{TIERS.map((t) => <tr key={t.name}><td>{t.name}</td><td>{t.range}</td></tr>)}</tbody>
            </table>
          </div>
          <h3>What earns points</h3>
          <div className="table-scroll">
            <table>
              <thead><tr><th>Factor</th><th>Up to</th><th>How to earn it</th></tr></thead>
              <tbody>
                {FACTORS.map((f) => <tr key={f.key}><td>{f.label}</td><td>{f.points}</td><td>{f.how}</td></tr>)}
                <tr><td>Community flags</td><td>−20</td><td>Each wallet that flags a transaction with you costs 2 points.</td></tr>
              </tbody>
            </table>
          </div>
          <h3>When QIEPay warns you</h3>
          <p>
            If the recipient's score is below <strong>{cfg.lowTrustScore}</strong>, or the community has flagged their wallet,
            the card and the payment screen show a warning, and you have to confirm “I know this person” before you can pay.
          </p>

          <h2 id="safety">Safety</h2>
          <ul>
            {SAFETY.map((s) => <li key={s.title}><strong>{s.title}.</strong> {s.body}</li>)}
          </ul>
          <h3>Contracts</h3>
          <div className="table-scroll">
            <table>
              <tbody>
                <tr><td>PayRouter</td><td><code>{cfg.router}</code></td></tr>
                <tr><td>ClaimEscrow</td><td><code>{cfg.escrow}</code></td></tr>
              </tbody>
            </table>
          </div>
          {cfg.explorer ? <p className="aside">Both are source-verified on the <a href={`${cfg.explorer}/address/${cfg.router}`} target="_blank" rel="noreferrer">QIE explorer</a>.</p> : null}

          <h2 id="currencies">Currencies &amp; fees</h2>
          <div className="table-scroll">
            <table>
              <thead><tr><th>Currency</th><th>What it is</th><th>Escrow limit per payment</th></tr></thead>
              <tbody>
                {cfg.tokens.map((t) => {
                  const l = cfg.escrowLimits.find((x) => x.symbol === t.symbol);
                  return <tr key={t.symbol}><td>{t.symbol}</td><td>{t.symbol === "QIE" ? "QIE's native coin" : t.name}</td><td>{l ? `${l.maxPerDeposit} ${t.symbol}` : "–"}</td></tr>;
                })}
              </tbody>
            </table>
          </div>
          <ul>
            <li><strong>QIEPay fee:</strong> none.</li>
            <li><strong>Network fee:</strong> a tiny amount of QIE, paid by the sender. Keep a little QIE in your wallet even when paying in USDT.</li>
            <li><strong>Claiming:</strong> free. QIEPay pays the network fee.</li>
            <li><strong>Stablecoins:</strong> the first time you pay with one, your wallet asks you to approve it, then to pay.</li>
          </ul>

          <h2 id="wallets">Wallets</h2>
          <p>
            Any wallet that supports {cfg.chainName} works. QIEPay switches your wallet to the right network, or adds it, when
            you pay. In QIE Wallet, use “Copy for QIE Wallet” on the payment screen and open the link in its browser. With a
            browser extension such as MetaMask, use “Open in browser”. You stay signed in as your Telegram account.
          </p>
          <p>
            No QIE ID yet? <a href={cfg.getQieIdUrl} target="_blank" rel="noreferrer">Get your QIE ID</a>. Free IDs are available.
          </p>

          <h2 id="commands">Commands</h2>
          <div className="table-scroll">
            <table>
              <thead><tr><th>Command</th><th>What it does</th></tr></thead>
              <tbody>{COMMANDS.map((c) => <tr key={c.cmd}><td><code>{c.cmd}</code></td><td>{c.what}</td></tr>)}</tbody>
            </table>
          </div>
          <p className="aside">In groups, the bot needs privacy mode off to recognise @handles.</p>

          <h2 id="faq">FAQ</h2>
          {faqs(ctx).map((f) => (
            <div key={f.q}>
              <h3>{f.q}</h3>
              <p>{f.a}</p>
            </div>
          ))}
        </article>
      </div>
    </Shell>
  );
}

function DocFeature({ f }: { f: Feature }) {
  return (
    <div>
      <h3 id={f.id}>{f.title}</h3>
      <p>{f.summary}</p>
      {f.command ? <span className="cmdbox">{f.command}</span> : null}
      <ol>{f.steps.map((s) => <li key={s}>{s}</li>)}</ol>
      {f.notes.length ? <ul>{f.notes.map((n) => <li key={n}>{n}</li>)}</ul> : null}
    </div>
  );
}

// ------------------------------------------------------------------ inside Telegram: compact cards

function MiniAppGuide({ section }: { section?: string }) {
  const cfg = useAppConfig();
  const ctx = featureCtx(cfg);
  const list = features(ctx);
  return (
    <Shell>
      <div className="guide-content">
        <Card className="hero">
          <p className="eyebrow"><Icon name="info" size={15} /> Guide</p>
          <h1>Everything QIEPay can do</h1>
          <p className="hero-sub">
            Send crypto to anyone in your Telegram groups by QIE ID or @handle. You sign every payment in your own wallet, and
            QIEPay never holds your money.
          </p>
        </Card>
        <nav className="chips" aria-label="Guide sections">
          {SECTIONS.map((s) => <button key={s.id} className="chip" onClick={() => jump(s.id)}>{s.label}</button>)}
        </nav>
        <section id="features" className="section">
          <h2 className="section-title">Features</h2>
          <p className="section-lead">{list.length} things you can do. Tap any of them for the steps.</p>
          {list.map((f) => <FeatureCard key={f.id} f={f} open={section === f.id} />)}
        </section>
        <section id="trust" className="section">
          <h2 className="section-title">How trust scores work</h2>
          <TrustIntro />
          <TiersCard />
          <FactorsCard />
          <WarningsCard lowTrustScore={cfg.lowTrustScore} />
        </section>
        <section id="safety" className="section">
          <h2 className="section-title">Safety</h2>
          <SafetyCard />
          <ContractsCard cfg={cfg} />
        </section>
        <section id="currencies" className="section">
          <h2 className="section-title">Currencies &amp; fees</h2>
          <CurrenciesCard cfg={cfg} />
          <FeesCard />
        </section>
        <section id="wallets" className="section">
          <h2 className="section-title">Wallets</h2>
          <WalletsCard cfg={cfg} />
          <GetIdCard />
        </section>
        <section id="commands" className="section">
          <h2 className="section-title">Commands</h2>
          <CommandsCard botUsername={cfg.botUsername} />
        </section>
        <section id="faq" className="section">
          <h2 className="section-title">FAQ</h2>
          <FaqList ctx={ctx} />
        </section>
      </div>
    </Shell>
  );
}

function FeatureCard({ f, open }: { f: Feature; open: boolean }) {
  return (
    <details id={f.id} className="card feature" open={open}>
      <summary>
        <span className="how-icon"><Icon name={f.icon} size={16} /></span>
        <span className="feature-head">
          <strong>{f.title}</strong>
          <span>{f.summary}</span>
        </span>
        <span className="feature-chev"><Icon name="chevron" size={16} /></span>
      </summary>
      <div className="feature-body">
        {f.command ? <div><span className="cmd">{f.command}</span></div> : null}
        <ol className="numbered">{f.steps.map((s) => <li key={s}>{s}</li>)}</ol>
        {f.notes.length ? <ul className="bullets small">{f.notes.map((n) => <li key={n}>{n}</li>)}</ul> : null}
      </div>
    </details>
  );
}
