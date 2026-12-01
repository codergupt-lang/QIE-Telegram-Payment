"use client";

import { useEffect, useState } from "react";
import { features } from "@/lib/features";
import { api } from "@/lib/api";
import { openExternal } from "@/lib/telegram";
import { useAppConfig } from "./Providers";
import { SiteFooter, SiteHeader } from "./Site";
import {
  ContractsCard, CurrenciesCard, FactorsCard, FaqList, FeesCard, SAFETY, TiersCard, TrustIntro, WarningsCard, featureCtx,
} from "./Content";
import { Button, Icon } from "./ui";

interface Stats {
  linkedUsers: number;
  linkedViaClaim: number;
  payments: number;
  activeGroups: number;
  claimRate: number | null;
  claims: number;
  escrowDeposits: number;
}

/** The public website (what people see when they open QIEPay outside Telegram). */
export function LandingView() {
  const cfg = useAppConfig();
  const ctx = featureCtx(cfg);
  const list = features(ctx);
  const [stats, setStats] = useState<Stats | null>(null);
  const openBot = () => openExternal(`https://t.me/${cfg.botUsername}`);

  useEffect(() => {
    api.get<Stats>("/api/stats").then(setStats, () => {});
  }, []);

  return (
    <div className="site">
      <SiteHeader />
      <main className="site-main full">
        {/* ------------------------------------------------ hero */}
        <section className="l-hero">
          <div className="container">
            <div>
              <span className="pill"><span className="net-dot" /> Live on {cfg.chainName}</span>
              <h1>
                Pay anyone in Telegram by their <span className="grad-text">QIE ID</span>
              </h1>
              <p className="lead">
                Send QIE or stablecoins to <strong>yourname.qie</strong> or any <strong>@handle</strong>, right inside your
                group chats. Every payment shows the recipient's verified status and trust score before you sign, and QIEPay
                never holds your money.
              </p>
              <div className="cta-row">
                <Button onClick={openBot}>Open @{cfg.botUsername}</Button>
                <a className="btn btn-secondary" href="/guide" style={{ width: "auto", textDecoration: "none", padding: "14px 24px" }}>
                  Read the guide
                </a>
              </div>
              <div className="assurances">
                <span><Icon name="check" size={16} /> Non-custodial</span>
                <span><Icon name="check" size={16} /> No QIEPay fees</span>
                <span><Icon name="check" size={16} /> Verified contracts</span>
              </div>
            </div>
            <ChatMock />
          </div>
        </section>

        {/* ------------------------------------------------ live stats */}
        <section className="l-section alt" style={{ padding: "40px 0" }}>
          <div className="container">
            <div className="strip">
              <Stat n={stats?.linkedUsers} label="QIE IDs linked" accent />
              <Stat n={stats?.payments} label="Payments on-chain" />
              <Stat n={stats?.activeGroups} label="Active groups" />
              <Stat
                n={stats ? (stats.claimRate === null ? "–" : `${Math.round(stats.claimRate * 100)}%`) : undefined}
                label="Escrow claim rate"
              />
            </div>
            <p className="strip-note">
              Live numbers from QIEPay's contracts on {cfg.chainName}. <a href="/stats">See all stats</a>
            </p>
          </div>
        </section>

        {/* ------------------------------------------------ features */}
        <section className="l-section" id="features">
          <div className="container">
            <div className="l-head">
              <p className="l-kicker">Features</p>
              <h2>Everything you need to pay people in groups</h2>
              <p>{list.length} features, all from a chat command. Each one is explained step by step in the guide.</p>
            </div>
            <div className="grid-3">
              {list.map((f) => (
                <a key={f.id} className="f-card" href={`/guide#${f.id}`}>
                  <span className="how-icon"><Icon name={f.icon} size={18} /></span>
                  <h3>{f.title}</h3>
                  <p>{f.summary}</p>
                  {f.command ? <div><span className="cmd">{f.command}</span></div> : null}
                  <span className="more">How it works <Icon name="arrow" size={14} /></span>
                </a>
              ))}
              <a className="f-card f-cta" href="/guide">
                <span className="how-icon"><Icon name="info" size={18} /></span>
                <h3>Read the full guide</h3>
                <p>Every feature step by step, how trust scores work, safety, fees, commands and FAQ.</p>
                <span className="more">Open the guide <Icon name="arrow" size={14} /></span>
              </a>
            </div>
          </div>
        </section>

        {/* ------------------------------------------------ how it works */}
        <section className="l-section alt" id="how">
          <div className="container">
            <div className="l-head">
              <p className="l-kicker">How it works</p>
              <h2>From chat command to paid in seconds</h2>
              <p>No app to install and no account to create. The bot works in any group it's added to.</p>
            </div>
            <div className="l-steps">
              <div className="l-step">
                <h3>Type a command</h3>
                <p>In any group with @{cfg.botUsername}: <span className="cmd">/pay yourname.qie 10 QIE</span>. The bot posts a payment card.</p>
              </div>
              <div className="l-step">
                <h3>Check who you're paying</h3>
                <p>The card shows the recipient's Verified QIE ID badge and QIE trust score, with a warning if anything looks off.</p>
              </div>
              <div className="l-step">
                <h3>Sign in your wallet</h3>
                <p>Tap Pay, confirm in your own wallet, and the card in the chat turns “✅ Paid” within seconds.</p>
              </div>
            </div>

            <div className="l-head" style={{ marginTop: 80 }}>
              <p className="l-kicker">Pay people who aren't on QIE yet</p>
              <h2>Every payment is an invitation</h2>
              <p>
                Pay any @handle, even if they've never used QIE. The money waits safely until they claim it with a free QIE ID.
              </p>
            </div>
            <div className="timeline">
              <div className="t-item">
                <div className="t-dot"><Icon name="send" /></div>
                <h3>You pay an @handle</h3>
                <p><span className="cmd">/pay @friend 5 USDT</span></p>
              </div>
              <div className="t-item">
                <div className="t-dot"><Icon name="lock" /></div>
                <h3>Held in escrow</h3>
                <p>The bot tells them they've been paid.</p>
              </div>
              <div className="t-item">
                <div className="t-dot"><Icon name="shieldCheck" /></div>
                <h3>They get a QIE ID</h3>
                <p>A free QIE ID, linked to their Telegram in one signature.</p>
              </div>
              <div className="t-item">
                <div className="t-dot"><Icon name="gift" /></div>
                <h3>They claim, gas-free</h3>
                <p>QIEPay pays the network fee. Unclaimed after {cfg.claimWindowDays} days? You take it back.</p>
              </div>
            </div>
          </div>
        </section>

        {/* ------------------------------------------------ trust */}
        <section className="l-section" id="trust">
          <div className="container">
            <div className="l-head">
              <p className="l-kicker">The trust layer</p>
              <h2>Know who you're paying before you sign</h2>
              <p>Plenty of tipping bots exist. QIEPay is built on verified names and QIE reputation, so impersonation doesn't work.</p>
            </div>
            <div className="grid-2">
              <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
                <TrustIntro />
                <TiersCard />
                <WarningsCard lowTrustScore={cfg.lowTrustScore} />
              </div>
              <FactorsCard />
            </div>
          </div>
        </section>

        {/* ------------------------------------------------ safety */}
        <section className="l-section alt" id="safety">
          <div className="container">
            <div className="l-head">
              <p className="l-kicker">Safety</p>
              <h2>Your money never touches QIEPay</h2>
              <p>Open-source contracts on {cfg.chainName}, verified on the explorer for anyone to read.</p>
            </div>
            <div className="grid-3">
              {SAFETY.map((s) => (
                <div key={s.title} className="f-card">
                  <span className="how-icon"><Icon name={s.icon} size={18} /></span>
                  <h3>{s.title}</h3>
                  <p>{s.body}</p>
                </div>
              ))}
            </div>
            <div style={{ maxWidth: 560, margin: "24px auto 0" }}>
              <ContractsCard cfg={cfg} />
            </div>
          </div>
        </section>

        {/* ------------------------------------------------ currencies & fees */}
        <section className="l-section" id="fees">
          <div className="container">
            <div className="l-head">
              <p className="l-kicker">Currencies &amp; fees</p>
              <h2>No QIEPay fees. Ever.</h2>
              <p>Pay in QIE, the native coin, or in stablecoins. You only pay QIE's tiny network fee.</p>
            </div>
            <div className="grid-2">
              <CurrenciesCard cfg={cfg} />
              <FeesCard />
            </div>
          </div>
        </section>

        {/* ------------------------------------------------ FAQ */}
        <section className="l-section alt" id="faq">
          <div className="container">
            <div className="l-head">
              <p className="l-kicker">FAQ</p>
              <h2>Questions, answered</h2>
            </div>
            <div className="grid-2 faq-grid">
              <FaqList ctx={ctx} />
            </div>
          </div>
        </section>

        {/* ------------------------------------------------ CTA */}
        <section className="l-section">
          <div className="container">
            <div className="cta-band">
              <div>
                <h2>Add @{cfg.botUsername} to your group</h2>
                <p>Tip jars, quiz rewards, split bills and payments, with a trust check on every one.</p>
              </div>
              <Button onClick={openBot}>Open in Telegram</Button>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}

function Stat({ n, label, accent }: { n: number | string | undefined; label: string; accent?: boolean }) {
  return (
    <div className={`stat ${accent ? "stat-accent" : ""}`}>
      <div className="stat-n">{n ?? "·"}</div>
      <div className="stat-label">{label}</div>
    </div>
  );
}

/** Illustration of a payment card in a Telegram group (example content). */
function ChatMock() {
  const cfg = useAppConfig();
  return (
    <div className="mock" aria-label="Example: a QIEPay payment card in a Telegram group">
      <div className="mock-window">
        <div className="mock-top">
          <div className="avatar">Q</div>
          <div>
            <strong>QIE Builders</strong>
            <span>Example group chat</span>
          </div>
        </div>
        <div className="mock-chat">
          <div className="bubble me">
            <div className="cmdline">/pay yourname.qie 10 QIE dinner</div>
          </div>
          <div className="bubble bot">
            <div className="who">@{cfg.botUsername}</div>
            <div className="bot-card">
              <strong>💸 Payment</strong>
              <span>From: @alice</span>
              <span>To: <strong>yourname.qie</strong></span>
              <span><span className="ok">✅ Verified</span> · Trust 72/100 (Strong)</span>
              <span>Amount: <strong>10 QIE</strong></span>
              <span>For: dinner</span>
            </div>
            <div className="bot-btn">Pay 10 QIE</div>
          </div>
        </div>
      </div>
      <div className="mock-badge">
        <span className="success-mark"><Icon name="check" size={18} stroke={2.5} /></span>
        Paid on {cfg.chainName}
      </div>
    </div>
  );
}
