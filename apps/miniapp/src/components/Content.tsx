"use client";

import { COMMANDS, FACTORS, TIERS, faqs, type FeatureContext } from "@/lib/features";
import type { AppConfig } from "@/lib/api";
import { GetQieId } from "./LinkView";
import { Card, ExternalLink, Icon, QieIdLogo, Row, short } from "./ui";

/** Shared explanatory blocks, used by both the landing page and the guide. */

export function featureCtx(cfg: AppConfig): FeatureContext {
  return { claimWindowDays: cfg.claimWindowDays, lowTrustScore: cfg.lowTrustScore, botUsername: cfg.botUsername };
}

export function TrustIntro() {
  return (
    <Card>
      <p>
        Every QIE wallet has a <strong>trust score from 0 to 100</strong>, calculated by QIE's reputation service from its
        on-chain history. QIEPay shows it on every card, so you can check who you're paying before you sign.
      </p>
      <div className="person">
        <span style={{ flex: "none" }}><QieIdLogo size={36} /></span>
        <p className="small">
          <strong>Verified QIE ID</strong> means the owner has completed identity verification with QIE ID. It's the
          single biggest part of the score.
        </p>
      </div>
    </Card>
  );
}

export function TiersCard() {
  return (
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
  );
}

export function FactorsCard() {
  return (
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
  );
}

export function WarningsCard({ lowTrustScore }: { lowTrustScore: number }) {
  return (
    <Card title="When QIEPay warns you">
      <ul className="bullets">
        <li>The recipient's score is below <strong>{lowTrustScore}</strong>, or</li>
        <li>the community has flagged their wallet.</li>
      </ul>
      <p className="small muted">
        You'll see the warning on the card and the payment screen, and you must confirm “I know this person” before you can
        pay. Open QIEPay from the bot to see your own score breakdown and how to raise it.
      </p>
    </Card>
  );
}

export const SAFETY = [
  { icon: "lock", title: "Non-custodial", body: "Payments move directly from your wallet to the recipient in one transaction. QIEPay never holds your money." },
  { icon: "shieldCheck", title: "Proven names", body: "A Telegram account can only be linked to a QIE ID with a signature from the wallet that owns it." },
  { icon: "gift", title: "Protected escrow", body: "Escrowed money is released only to the right Telegram user's QIE ID, and only the sender can take it back. Nobody can block that refund." },
  { icon: "shield", title: "Capped risk", body: "Each escrowed payment and each day's claims have limits. If QIEPay's server were ever compromised, losses would be capped while claims are paused." },
  { icon: "check", title: "Open and verified", body: "QIEPay's contracts are open source and verified on the QIE explorer, so anyone can read exactly what they do." },
  { icon: "alert", title: "No secrets, ever", body: "QIEPay never asks for your seed phrase or private key." },
] as const;

export function SafetyCard() {
  return (
    <Card>
      <ul className="checks">
        {SAFETY.map((s) => (
          <li key={s.title}>
            <Icon name={s.icon} size={16} />
            <span><strong>{s.title}.</strong> {s.body}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function ContractsCard({ cfg }: { cfg: AppConfig }) {
  const link = (a: string) => (cfg.explorer ? <ExternalLink href={`${cfg.explorer}/address/${a}`}>{short(a)}</ExternalLink> : short(a));
  return (
    <Card title={`Contracts on ${cfg.chainName}`}>
      <Row label="PayRouter">{link(cfg.router)}</Row>
      <Row label="ClaimEscrow">{link(cfg.escrow)}</Row>
    </Card>
  );
}

export function CurrenciesCard({ cfg }: { cfg: AppConfig }) {
  return (
    <Card title="Currencies">
      <div className="list">
        {cfg.tokens.map((t) => {
          const limit = cfg.escrowLimits.find((l) => l.symbol === t.symbol);
          return (
            <div key={t.symbol} className="list-item">
              <div className="list-main">
                <div className="list-title">{t.symbol}</div>
                <div className="list-sub">{t.symbol === "QIE" ? "QIE's native coin" : t.name}</div>
              </div>
              {limit ? (
                <span className="small muted" style={{ textAlign: "right" }}>
                  Escrow up to {limit.maxPerDeposit}
                  <br />
                  per payment
                </span>
              ) : null}
            </div>
          );
        })}
      </div>
    </Card>
  );
}

export function FeesCard() {
  return (
    <Card title="Fees">
      <ul className="bullets">
        <li><strong>QIEPay fee:</strong> none.</li>
        <li><strong>Network fee:</strong> a tiny amount of QIE, paid by the person sending. Keep a little QIE in your wallet even when paying in USDT.</li>
        <li><strong>Claiming:</strong> free. QIEPay pays the network fee for you.</li>
        <li><strong>Stablecoins:</strong> the first time you pay with one, your wallet asks you to approve it, then to pay.</li>
      </ul>
    </Card>
  );
}

export function WalletsCard({ cfg }: { cfg: AppConfig }) {
  return (
    <Card title="Wallets">
      <p>Any wallet that supports {cfg.chainName} works. QIEPay switches your wallet to the network, or adds it, when you pay.</p>
      <ul className="bullets">
        <li><strong>QIE Wallet:</strong> tap “Copy for QIE Wallet” on the payment screen and open the link in QIE Wallet's browser.</li>
        <li><strong>Browser extensions</strong> such as MetaMask: tap “Open in browser” to continue in your browser.</li>
        {cfg.walletConnectProjectId ? <li><strong>Mobile wallets:</strong> choose WalletConnect to approve in your wallet app.</li> : null}
      </ul>
      <p className="small muted">You stay signed in as your Telegram account when you continue in a browser.</p>
    </Card>
  );
}

export function GetIdCard() {
  return (
    <Card>
      <p><strong>No QIE ID yet?</strong> Your QIE ID is your name on QIE, like yourname.qie. Free IDs are available.</p>
      <GetQieId />
    </Card>
  );
}

export function CommandsCard({ botUsername }: { botUsername: string }) {
  return (
    <Card title="Commands">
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
        Use the commands in a group with @{botUsername}. In groups, the bot needs privacy mode off to recognise @handles.
      </p>
    </Card>
  );
}

export function FaqList({ ctx }: { ctx: FeatureContext }) {
  return (
    <>
      {faqs(ctx).map((f) => (
        <details key={f.q} className="card faq">
          <summary>{f.q}<Icon name="chevron" size={16} /></summary>
          <p>{f.a}</p>
        </details>
      ))}
    </>
  );
}
