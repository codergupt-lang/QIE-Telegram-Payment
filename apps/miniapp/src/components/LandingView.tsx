"use client";

import { useState } from "react";
import { FACTORS, TIERS, faqs, features, type Feature } from "@/lib/features";
import { api, type Trust } from "@/lib/api";
import { normalizeQieName } from "@qiepay/shared";
import { useAppConfig } from "./Providers";
import { SiteFooter, SiteHeader } from "./Site";
import { featureCtx } from "./Content";
import { Demo } from "./Demo";
import { Icon, type IconName } from "./ui";

/** The public website: what people see when they open QIEPay outside Telegram. */
export function LandingView() {
  const cfg = useAppConfig();
  const ctx = featureCtx(cfg);
  const list = features(ctx);
  const bot = `https://t.me/${cfg.botUsername}`;

  return (
    <div className="site">
      <SiteHeader />
      <main>
        {/* ------------------------------------------------ hero */}
        <section className="s-hero">
          <div className="wrap">
            <div>
              <span className="s-live"><i /> Live on {cfg.chainName}</span>
              <h1>
                Send crypto in Telegram. <span className="gtext">By name.</span>
              </h1>
              <p className="lead">
                Type <strong>/pay yourname.qie 10 QIE</strong> in any group. QIEPay checks who you're paying, you sign in
                your own wallet, and the card in the chat turns <strong>Paid</strong>. No app to install, no fees, and the
                bot never holds your money.
              </p>
              <div className="s-actions">
                <a className="b b-primary" href={bot} target="_blank" rel="noreferrer">
                  Add @{cfg.botUsername} <Icon name="arrow" size={16} />
                </a>
                <a className="b b-ghost" href="/guide">Read the docs</a>
              </div>
              <div className="s-proof">
                <span><Icon name="check" size={15} /> Non-custodial</span>
                <span><Icon name="check" size={15} /> Trust score on every payment</span>
                <span><Icon name="check" size={15} /> Verified contracts</span>
              </div>
            </div>
            <Demo botUsername={cfg.botUsername} />
          </div>
        </section>

        {/* ------------------------------------------------ escrow loop */}
        <section className="s-sec" id="how">
          <div className="wrap">
            <div className="s-intro">
              <div>
                <span className="s-label">/pay @handle</span>
                <h2>Pay people who aren't on QIE yet</h2>
              </div>
              <p>
                Most people in your group don't have a QIE ID. Pay their @handle anyway: the money waits safely, and claiming
                it is their reason to get one.
              </p>
            </div>
            <div className="loop">
              <Step when="Day 0" title="You pay their @handle" code="/pay @rahul 5 USDT">
                Your payment goes into QIEPay's escrow contract, addressed to their Telegram account.
              </Step>
              <Step when="Seconds later" title="They're told in the chat" code="Claim 5 USDT">
                The bot mentions them in the group, and messages them directly if they've started the bot.
              </Step>
              <Step when="When they're ready" title="They get a free QIE ID">
                They link it to their Telegram account with one signature. No fee, no funds moved.
              </Step>
              <Step when={`Within ${cfg.claimWindowDays} days`} title="They claim, gas-free">
                QIEPay pays the network fee. Their 5 USDT lands in the wallet behind their new QIE ID.
              </Step>
            </div>
            <div className="loop-foot">
              <Icon name="undo" size={18} />
              <span>Not claimed within {cfg.claimWindowDays} days? You take it back. Nobody can stop that refund, QIEPay included.</span>
            </div>
          </div>
        </section>

        {/* ------------------------------------------------ trust */}
        <section className="s-sec" id="trust">
          <div className="wrap">
            <div className="s-intro">
              <div>
                <span className="s-label">trust check</span>
                <h2>Know who you're paying before you sign</h2>
              </div>
              <p>
                Every card shows the recipient's QIE trust score and whether they're a Verified QIE ID. Scores below{" "}
                {cfg.lowTrustScore}, or wallets the community has flagged, get a warning the payer has to confirm.
              </p>
            </div>
            <div className="trust-grid">
              <TrustChecker lowTrustScore={cfg.lowTrustScore} />
              <Points />
            </div>
          </div>
        </section>

        {/* ------------------------------------------------ security */}
        <section className="s-sec" id="security">
          <div className="wrap">
            <div className="s-intro">
              <div>
                <span className="s-label">security</span>
                <h2>Your money never touches QIEPay</h2>
              </div>
              <p>Two small contracts on {cfg.chainName}, open source and verified on the explorer, so anyone can read exactly what they do.</p>
            </div>
            <div className="sec-grid">
              <div className="claims">
                <Claim icon="lock" title="Payments go straight to the recipient">
                  PayRouter moves your money from your wallet to theirs in a single transaction. It has no owner and never keeps a balance.
                </Claim>
                <Claim icon="shieldCheck" title="Names have to be proven">
                  A Telegram account can only be linked to a QIE ID with a signature from the wallet that owns it, so nobody can pose as yourname.qie.
                </Claim>
                <Claim icon="gift" title="Escrow only pays the right person">
                  ClaimEscrow releases a payment only to the QIE ID linked to the recipient's Telegram account, and only the sender can take it back.
                </Claim>
                <Claim icon="shield" title="Limits cap the worst case">
                  Every escrowed payment and every day's claims have a ceiling, so a compromised QIEPay server could take at most one day's limit per currency before claims are paused.
                </Claim>
              </div>
              <div className="ledger">
                <h3>Contracts on {cfg.chainName}</h3>
                <Contract name="PayRouter" address={cfg.router} explorer={cfg.explorer} />
                <Contract name="ClaimEscrow" address={cfg.escrow} explorer={cfg.explorer} />
                {cfg.escrowLimits.length ? (
                  <div className="table-scroll">
                    <table className="limits">
                      <thead>
                        <tr><th>Escrow limits</th><th>Per payment</th><th>Claimed per day</th></tr>
                      </thead>
                      <tbody>
                        {cfg.escrowLimits.map((l) => (
                          <tr key={l.symbol}><td>{l.symbol}</td><td>{l.maxPerDeposit}</td><td>{l.dailyClaimLimit}</td></tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </section>

        {/* ------------------------------------------------ feature index */}
        <section className="s-sec" id="features">
          <div className="wrap">
            <div className="s-intro">
              <div>
                <span className="s-label">everything it does</span>
                <h2>{list.length} commands and screens, one bot</h2>
              </div>
              <p>Each one is documented step by step. Pick any to read how it works.</p>
            </div>
            <div className="index">
              <IndexGroup title="In the chat" items={list.filter((f) => ["pay-name", "pay-handle", "tip", "split", "request"].includes(f.id))} />
              <IndexGroup title="Your account" items={list.filter((f) => ["link", "claim", "refund", "me"].includes(f.id))} />
              <IndexGroup title="Trust and transparency" items={list.filter((f) => ["trust-check", "stats"].includes(f.id))} />
            </div>
          </div>
        </section>

        {/* ------------------------------------------------ FAQ */}
        <section className="s-sec" id="faq">
          <div className="wrap faq-wrap">
            <div className="side">
              <span className="s-label">faq</span>
              <h2>Questions people ask</h2>
              <p>More in the <a href="/guide">docs</a>.</p>
            </div>
            <div>
              {faqs(ctx).map((f, i) => (
                <details key={f.q} className="qa" open={i === 0}>
                  <summary>{f.q}<Icon name="plus" size={18} /></summary>
                  <p>{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* ------------------------------------------------ close */}
        <section className="s-close">
          <div className="wrap">
            <div>
              <h2>Add QIEPay to <em>your group</em></h2>
              <span className="mono">@{cfg.botUsername} · /help</span>
            </div>
            <a className="b b-primary" href={bot} target="_blank" rel="noreferrer">
              Open in Telegram <Icon name="arrow" size={16} />
            </a>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}

function Step({ when, title, code, children }: { when: string; title: string; code?: string; children: React.ReactNode }) {
  return (
    <div className="loop-step">
      <span className="loop-when">{when}</span>
      <h3>{title}</h3>
      <p>{children}</p>
      {code ? <code>{code}</code> : null}
    </div>
  );
}

function Claim({ icon, title, children }: { icon: IconName; title: string; children: React.ReactNode }) {
  return (
    <div className="claim">
      <span className="ic"><Icon name={icon} size={18} /></span>
      <div>
        <h3>{title}</h3>
        <p>{children}</p>
      </div>
    </div>
  );
}

function Contract({ name, address, explorer }: { name: string; address: string; explorer: string | null }) {
  return (
    <div className="contract">
      <div className="contract-top">
        <b>{name}</b>
        <span className="verified-chip"><Icon name="check" size={14} /> Source verified</span>
      </div>
      <code>{address}</code>
      {explorer ? <a href={`${explorer}/address/${address}`} target="_blank" rel="noreferrer">View on QIE explorer →</a> : null}
    </div>
  );
}

function IndexGroup({ title, items }: { title: string; items: Feature[] }) {
  return (
    <div className="index-group">
      <h3>{title}</h3>
      {items.map((f) => (
        <a key={f.id} className="index-item" href={`/guide#${f.id}`}>
          <strong>{f.title} <Icon name="arrow" size={16} /></strong>
          <span>{f.summary}</span>
          {f.command ? <code>{f.command}</code> : null}
        </a>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ trust checker

const EXAMPLE: Trust & { name: string } = { name: "yourname.qie", score: 72, tier: "Strong", penalty: 0, verified: true, warning: null };

/** Looks up any QIE ID's live trust score through QIEPay's API (QIE's reputation service). */
function TrustChecker({ lowTrustScore }: { lowTrustScore: number }) {
  const [input, setInput] = useState("");
  const [result, setResult] = useState<(Trust & { name: string }) | null>(null);
  const [state, setState] = useState<"example" | "loading" | "live" | "error">("example");
  const [error, setError] = useState("");
  const shown = state === "live" && result ? result : EXAMPLE;

  async function check(e: React.FormEvent) {
    e.preventDefault();
    const name = normalizeQieName(input);
    if (!name) {
      setState("error");
      setError("Enter a QIE ID like yourname.qie.");
      return;
    }
    setState("loading");
    try {
      const t = await api.get<Trust>(`/api/trust/${encodeURIComponent(name)}`);
      if (t.score === null) {
        setState("error");
        setError(`No score for ${name}. It may not be registered, or QIE's reputation service didn't answer. Try again shortly.`);
        return;
      }
      setResult({ ...t, name });
      setState("live");
    } catch {
      setState("error");
      setError("QIE's reputation service didn't answer. Try again shortly.");
    }
  }

  const score = shown.score ?? 0;
  const tierIndex = TIERS.findIndex((t) => t.name === shown.tier);

  return (
    <div className="checker">
      <form onSubmit={check}>
        <label htmlFor="trust-name" className="sr-only" style={{ position: "absolute", left: -9999 }}>QIE ID</label>
        <input id="trust-name" value={input} onChange={(e) => setInput(e.target.value)} placeholder="yourname.qie" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
        <button className="b b-primary" type="submit" disabled={state === "loading"}>
          {state === "loading" ? "Checking…" : "Check"}
        </button>
      </form>
      <div className="result">
        <Gauge score={score} warn={!!shown.warning || score < lowTrustScore} />
        <div>
          <h3>
            {shown.name}
            {state !== "live" ? <span className="example-flag">example</span> : null}
          </h3>
          <div className="result-tags">
            <span className="tag">{shown.tier}</span>
            <span className={`tag ${shown.verified ? "ok" : ""}`}>{shown.verified ? "✓ Verified QIE ID" : "Not verified"}</span>
            {shown.warning ? <span className="tag warn">{shown.warning}</span> : null}
          </div>
          <p className="result-note">
            {state === "live" ? "Live from QIE's reputation service." : "Type a QIE ID to see its live score."}
          </p>
        </div>
      </div>
      {state === "error" ? <p className="result-note" style={{ color: "var(--warn)", marginTop: 12 }}>{error}</p> : null}
      <div className="tiers-row" aria-label="Score tiers">
        {TIERS.map((t, i) => (
          <div key={t.name} className={i === tierIndex ? "on" : ""}>
            <b>{t.name}</b>
            <span>{t.range}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Half-circle gauge, drawn to scale: the arc covers score/100 of the half circle. */
function Gauge({ score, warn }: { score: number; warn: boolean }) {
  const r = 60;
  const len = Math.PI * r;
  const frac = Math.max(0, Math.min(100, score)) / 100;
  return (
    <svg className="gauge" viewBox="0 0 150 92" role="img" aria-label={`Trust score ${score.toFixed(0)} out of 100`}>
      <defs>
        <linearGradient id="g-arc" x1="0" x2="1">
          <stop offset="0" stopColor="#ee1063" />
          <stop offset="1" stopColor="#6868ae" />
        </linearGradient>
      </defs>
      <path d="M15 80 A60 60 0 0 1 135 80" fill="none" stroke="var(--surface-2)" strokeWidth="12" strokeLinecap="round" />
      <path
        d="M15 80 A60 60 0 0 1 135 80"
        fill="none"
        stroke={warn ? "var(--warn)" : "url(#g-arc)"}
        strokeWidth="12"
        strokeLinecap="round"
        strokeDasharray={`${len * frac} ${len}`}
      />
      <text x="75" y="74" textAnchor="middle" fontSize="34" fontWeight="700" fill="var(--ink)">{score.toFixed(0)}</text>
      <text x="75" y="90" textAnchor="middle" fontSize="11" fill="var(--ink-3)">of 100</text>
    </svg>
  );
}

// Pink-to-violet steps for the 8 factors, in brand order.
const SHADES = ["#ee1063", "#dc1a6c", "#c62777", "#b03282", "#9a3f8d", "#874c98", "#775aa3", "#6868ae"];

function Points() {
  return (
    <div className="points">
      <h3>What the 100 points are made of</h3>
      <p>QIE's reputation service scores every wallet from its on-chain history. The bar is drawn to scale.</p>
      <div className="pbar" role="img" aria-label="Score factors by weight">
        {FACTORS.map((f, i) => (
          <span key={f.key} style={{ flex: f.points, background: SHADES[i] }} title={`${f.label}: ${f.points}`}>{f.points}</span>
        ))}
      </div>
      <div className="plegend">
        {FACTORS.map((f, i) => (
          <div key={f.key}>
            <i style={{ background: SHADES[i] }} />
            <span>{f.label}</span>
            <em>{f.points}</em>
            <small>{f.how}</small>
          </div>
        ))}
      </div>
      <div className="penalty">
        <span>Community flags: each wallet that flags a transaction with them</span>
        <em>−2 each, up to −20</em>
      </div>
    </div>
  );
}
