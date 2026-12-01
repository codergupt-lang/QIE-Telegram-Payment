"use client";

import { useEffect } from "react";
import { features, type Feature } from "@/lib/features";
import { openExternal } from "@/lib/telegram";
import { useAppConfig } from "./Providers";
import { Shell, inTelegram } from "./Site";
import {
  CommandsCard, ContractsCard, CurrenciesCard, FactorsCard, FaqList, FeesCard, GetIdCard, SafetyCard, TiersCard,
  TrustIntro, WalletsCard, WarningsCard, featureCtx,
} from "./Content";
import { Button, Card, Icon } from "./ui";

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
  if (!inTelegram()) history.replaceState(null, "", `#${id}`);
}

/** Everything QIEPay does, explained. `section` scrolls to a feature or section on open. */
export function GuideView({ section }: { section?: string }) {
  const cfg = useAppConfig();
  const ctx = featureCtx(cfg);
  const list = features(ctx);
  const web = !inTelegram();

  useEffect(() => {
    if (section) setTimeout(() => jump(section), 150);
  }, [section]);

  const content = (
    <div className="guide-content">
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
        <p className="section-lead">{list.length} things you can do. Open any of them for the steps.</p>
        {list.map((f) => <FeatureCard key={f.id} f={f} open={section === f.id || web} />)}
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

      {web ? (
        <Button onClick={() => openExternal(`https://t.me/${cfg.botUsername}`)}>Open @{cfg.botUsername} in Telegram</Button>
      ) : null}
    </div>
  );

  if (!web) return <Shell>{content}</Shell>;

  return (
    <Shell width="wide">
      <div className="guide-layout">
        <aside className="toc" aria-label="On this page">
          <h4>On this page</h4>
          {SECTIONS.map((s) => (
            <div key={s.id} style={{ display: "contents" }}>
              <button onClick={() => jump(s.id)}>{s.label}</button>
              {s.id === "features"
                ? list.map((f) => (
                    <button key={f.id} className="toc-sub" onClick={() => jump(f.id)}>{f.title}</button>
                  ))
                : null}
            </div>
          ))}
        </aside>
        {content}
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
