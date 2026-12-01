"use client";

import { useEffect } from "react";
import { COMMANDS, FACTORS, TIERS, faqs, features, type Feature } from "@/lib/features";
import { openExternal, tg } from "@/lib/telegram";
import { useAppConfig } from "./Providers";
import { GetQieId } from "./LinkView";
import { Button, Card, ExternalLink, Footer, Icon, QieIdLogo, Row, TopBar, short } from "./ui";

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
  const cfg = useAppConfig();
  const ctx = { claimWindowDays: cfg.claimWindowDays, lowTrustScore: cfg.lowTrustScore, botUsername: cfg.botUsername };
  const list = features(ctx);

  useEffect(() => {
    if (section) setTimeout(() => jump(section), 150);
  }, [section]);

  return (
    <main className="page">
      <TopBar network={cfg.chainName} />

      <Card className="hero">
        <p className="eyebrow"><Icon name="info" size={15} /> Guide</p>
        <h1>Everything QIEPay can do</h1>
        <p className="hero-sub">
          Send crypto to anyone in your Telegram groups by QIE ID or @handle. You sign every payment in your own wallet,
          and QIEPay never holds your money.
        </p>
      </Card>

      <nav className="chips" aria-label="Guide sections">
        {SECTIONS.map((s) => (
          <button key={s.id} className="chip" onClick={() => jump(s.id)}>{s.label}</button>
        ))}
      </nav>

      <section id="features" className="section">
        <h2 className="section-title">Features</h2>
        <p className="section-lead">{list.length} things you can do. Tap any of them for the steps.</p>
        {list.map((f) => <FeatureCard key={f.id} f={f} open={section === f.id} />)}
      </section>

      <section id="trust" className="section">
        <h2 className="section-title">How trust scores work</h2>
        <Card>
          <p>
            Every QIE wallet has a <strong>trust score from 0 to 100</strong>, calculated by QIE's reputation service from
            its on-chain history. QIEPay shows it on every card, so you can check who you're paying before you sign.
          </p>
          <div className="person">
            <span style={{ flex: "none" }}><QieIdLogo size={36} /></span>
            <p className="small">
              <strong>Verified QIE ID</strong> means the owner has completed identity verification with QIE ID. It's the
              single biggest part of the score.
            </p>
          </div>
        </Card>
        <Card title="Tiers">
          <div className="tiers">
            {TIERS.map((t) => (
              <div key={t.name} className="tier-cell">
                <span className="tier">{t.name}</span>
                <span className="small muted">{t.range}</span>
              </div>
            ))}
          </div>
        </Card>
        <Card title="What earns points">
          <div className="list">
            {FACTORS.map((f) => (
              <div key={f.key} className="list-item">
                <div className="list-main">
                  <div className="list-title">{f.label}</div>
                  <div className="list-sub">{f.how}</div>
                </div>
                <span className="pts">up to {f.points}</span>
              </div>
            ))}
            <div className="list-item">
              <div className="list-main">
                <div className="list-title">Community flags</div>
                <div className="list-sub">Wallets you transact with can flag a transaction. Each flag costs 2 points.</div>
              </div>
              <span className="pts pts-neg">up to −20</span>
            </div>
          </div>
        </Card>
        <Card title="When QIEPay warns you">
          <ul className="bullets">
            <li>The recipient's score is below <strong>{cfg.lowTrustScore}</strong>, or</li>
            <li>the community has flagged their wallet.</li>
          </ul>
          <p className="small muted">
            You'll see the warning on the card and the payment screen, and you must confirm “I know this person” before
            you can pay. Open QIEPay from the bot to see your own score breakdown and how to raise it.
          </p>
        </Card>
      </section>

      <section id="safety" className="section">
        <h2 className="section-title">Safety</h2>
        <Card>
          <ul className="checks">
            <li><Icon name="lock" size={16} /><span><strong>Non-custodial.</strong> Payments move directly from your wallet to the recipient in one transaction. QIEPay never holds your money.</span></li>
            <li><Icon name="shieldCheck" size={16} /><span><strong>Proven names.</strong> A Telegram account can only be linked to a QIE ID with a signature from the wallet that owns it.</span></li>
            <li><Icon name="gift" size={16} /><span><strong>Protected escrow.</strong> Escrowed money is released only to the right Telegram user's QIE ID, and only the sender can take it back. Nobody can block that refund.</span></li>
            <li><Icon name="shield" size={16} /><span><strong>Capped risk.</strong> Each escrowed payment and each day's claims have limits. If QIEPay's server were ever compromised, losses would be capped while claims are paused.</span></li>
            <li><Icon name="check" size={16} /><span><strong>Open and verified.</strong> QIEPay's contracts are open source and verified on the QIE explorer, so anyone can read exactly what they do.</span></li>
            <li><Icon name="alert" size={16} /><span><strong>No secrets, ever.</strong> QIEPay never asks for your seed phrase or private key.</span></li>
          </ul>
        </Card>
        <Card title="Contracts on QIE Mainnet">
          <Row label="PayRouter">
            {cfg.explorer ? <ExternalLink href={`${cfg.explorer}/address/${cfg.router}`}>{short(cfg.router)}</ExternalLink> : short(cfg.router)}
          </Row>
          <Row label="ClaimEscrow">
            {cfg.explorer ? <ExternalLink href={`${cfg.explorer}/address/${cfg.escrow}`}>{short(cfg.escrow)}</ExternalLink> : short(cfg.escrow)}
          </Row>
        </Card>
      </section>

      <section id="currencies" className="section">
        <h2 className="section-title">Currencies &amp; fees</h2>
        <Card>
          <div className="list">
            {cfg.tokens.map((t) => {
              const limit = cfg.escrowLimits.find((l) => l.symbol === t.symbol);
              return (
                <div key={t.symbol} className="list-item">
                  <div className="list-main">
                    <div className="list-title">{t.symbol}</div>
                    <div className="list-sub">{t.symbol === "QIE" ? "QIE's native coin" : t.name}</div>
                  </div>
                  {limit ? <span className="small muted" style={{ textAlign: "right" }}>Escrow up to {limit.maxPerDeposit}<br />per payment</span> : null}
                </div>
              );
            })}
          </div>
        </Card>
        <Card title="Fees">
          <ul className="bullets">
            <li><strong>QIEPay fee:</strong> none.</li>
            <li><strong>Network fee:</strong> a tiny amount of QIE, paid by the person sending. Keep a little QIE in your wallet even when paying in USDT.</li>
            <li><strong>Claiming:</strong> free. QIEPay pays the network fee for you.</li>
            <li><strong>Stablecoins:</strong> the first time you pay with one, your wallet asks you to approve it, then to pay.</li>
          </ul>
        </Card>
      </section>

      <section id="wallets" className="section">
        <h2 className="section-title">Wallets</h2>
        <Card>
          <p>Any wallet that supports QIE Mainnet works. QIEPay switches your wallet to QIE Mainnet, or adds it, when you pay.</p>
          <ul className="bullets">
            <li><strong>QIE Wallet:</strong> tap “Copy for QIE Wallet” on the payment screen and open the link in QIE Wallet's browser.</li>
            <li><strong>Browser extensions</strong> such as MetaMask: tap “Open in browser” to continue in your browser.</li>
            {cfg.walletConnectProjectId ? (
              <li><strong>Mobile wallets:</strong> choose WalletConnect to approve in your wallet app.</li>
            ) : null}
          </ul>
          <p className="small muted">You stay signed in as your Telegram account when you continue in a browser.</p>
        </Card>
        <Card>
          <p><strong>No QIE ID yet?</strong> Your QIE ID is your name on QIE, like yourname.qie. Free IDs are available.</p>
          <GetQieId />
        </Card>
      </section>

      <section id="commands" className="section">
        <h2 className="section-title">Commands</h2>
        <Card>
          <div className="list">
            {COMMANDS.map((c) => (
              <div key={c.cmd} className="list-item">
                <div className="list-main">
                  <div><span className="cmd">{c.cmd}</span></div>
                  <div className="list-sub" style={{ marginTop: 4 }}>{c.what}</div>
                </div>
              </div>
            ))}
          </div>
          <p className="small muted">
            Use the commands in a group with @{cfg.botUsername}. In groups, the bot needs privacy mode off to recognise @handles.
          </p>
        </Card>
      </section>

      <section id="faq" className="section">
        <h2 className="section-title">FAQ</h2>
        {faqs(ctx).map((f) => (
          <details key={f.q} className="card faq">
            <summary>{f.q}<Icon name="chevron" size={16} /></summary>
            <p>{f.a}</p>
          </details>
        ))}
      </section>

      {!tg() ? (
        <Button onClick={() => openExternal(`https://t.me/${cfg.botUsername}`)}>Open @{cfg.botUsername} in Telegram</Button>
      ) : null}

      <Footer />
    </main>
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
        <ol className="numbered">
          {f.steps.map((s) => <li key={s}>{s}</li>)}
        </ol>
        {f.notes.length ? (
          <ul className="bullets small">
            {f.notes.map((n) => <li key={n}>{n}</li>)}
          </ul>
        ) : null}
      </div>
    </details>
  );
}
