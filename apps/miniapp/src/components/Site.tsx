"use client";

import { useState, type ReactNode } from "react";
import { tg } from "@/lib/telegram";
import { useAppConfig } from "./Providers";
import { Footer, Icon, QieMark, TopBar, short } from "./ui";

/** True inside the Telegram Mini App; false in a normal browser (the website). */
export function inTelegram() {
  return !!tg();
}

const NAV = [
  { href: "/#how", label: "How it works" },
  { href: "/#trust", label: "Trust check" },
  { href: "/#security", label: "Security" },
  { href: "/guide", label: "Docs" },
  { href: "/stats", label: "Stats" },
];

export function Brand() {
  return (
    <a className="s-brand" href="/" aria-label="QIEPay home">
      <QieMark height={34} />
      <span>QIEPay</span>
    </a>
  );
}

export function SiteHeader() {
  const cfg = useAppConfig();
  const [open, setOpen] = useState(false);
  const path = typeof window !== "undefined" ? window.location.pathname : "/";
  const bot = `https://t.me/${cfg.botUsername}`;
  return (
    <header className="s-header">
      <div className="wrap">
        <Brand />
        <nav className="s-nav" aria-label="Main">
          {NAV.map((n) => (
            <a key={n.href} href={n.href} aria-current={n.href === path ? "page" : undefined}>{n.label}</a>
          ))}
        </nav>
        <a className="s-cta" href={bot} target="_blank" rel="noreferrer">
          Open in Telegram <Icon name="arrow" size={15} />
        </a>
        <button className="s-menu" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(!open)}>
          <Icon name={open ? "x" : "menu"} size={20} />
        </button>
      </div>
      <nav className={`s-mobile ${open ? "open" : ""}`} aria-label="Mobile">
        {NAV.map((n) => (
          <a key={n.href} href={n.href} onClick={() => setOpen(false)}>{n.label}</a>
        ))}
        <a className="b b-primary" href={bot} target="_blank" rel="noreferrer">Open @{cfg.botUsername}</a>
      </nav>
    </header>
  );
}

export function SiteFooter() {
  const cfg = useAppConfig();
  const ex = cfg.explorer;
  const contract = (label: string, a: string) =>
    ex ? <a href={`${ex}/address/${a}`} target="_blank" rel="noreferrer">{label} <span className="mono">{short(a)}</span></a> : <span>{label} {short(a)}</span>;
  return (
    <footer className="s-footer">
      <div className="wrap">
        <div className="about">
          <Brand />
          <p>Send crypto to anyone in your Telegram groups by QIE ID or @handle, with a trust check before every payment.</p>
        </div>
        <div>
          <h4>Product</h4>
          <ul>
            <li><a href="/#how">How it works</a></li>
            <li><a href="/#trust">Trust check</a></li>
            <li><a href="/guide">Docs</a></li>
            <li><a href="/stats">Stats</a></li>
          </ul>
        </div>
        <div>
          <h4>Contracts</h4>
          <ul>
            <li>{contract("PayRouter", cfg.router)}</li>
            <li>{contract("ClaimEscrow", cfg.escrow)}</li>
            <li><a href="/guide#safety">How funds are protected</a></li>
          </ul>
        </div>
        <div>
          <h4>QIE</h4>
          <ul>
            <li><a href={cfg.getQieIdUrl} target="_blank" rel="noreferrer">Get your QIE ID</a></li>
            {ex ? <li><a href={ex} target="_blank" rel="noreferrer">QIE explorer</a></li> : null}
            <li><a href={`https://t.me/${cfg.botUsername}`} target="_blank" rel="noreferrer">@{cfg.botUsername}</a></li>
          </ul>
        </div>
        <div className="base">
          <span>© {new Date().getFullYear()} QIEPay · Built on QIE Blockchain</span>
          <span>Non-custodial. QIEPay never holds your funds.</span>
        </div>
      </div>
    </footer>
  );
}

/**
 * Page frame. Inside Telegram: the compact phone layout. In a browser, one of:
 *  - "split":  checkout-style halves (summary left, action right), for paying and claiming
 *  - "wide":   a centred 1080px column, for the signed-in home and stats
 *  - "narrow": a centred 560px column, for linking and refunds
 *  - "bare":   no wrapper, the page lays itself out (landing, docs)
 */
export function Shell({ children, width = "narrow" }: { children: ReactNode; width?: "split" | "wide" | "narrow" | "bare" }) {
  const cfg = useAppConfig();
  if (inTelegram()) {
    return (
      <main className="page">
        <TopBar network={cfg.chainName} />
        {children}
        <Footer />
      </main>
    );
  }
  const main =
    width === "split" ? <main className="s-app">{children}</main>
    : width === "bare" ? <main style={{ flex: 1 }}>{children}</main>
    : <main className={`s-center ${width === "narrow" ? "narrow" : ""}`}>{children}</main>;
  return (
    <div className="site">
      <SiteHeader />
      {main}
      <SiteFooter />
    </div>
  );
}
