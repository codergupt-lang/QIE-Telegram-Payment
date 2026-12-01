"use client";

import { useState, type ReactNode } from "react";
import { openExternal, tg } from "@/lib/telegram";
import { useAppConfig } from "./Providers";
import { Button, Footer, Icon, QieMark, TopBar, short } from "./ui";

/** True inside the Telegram Mini App; false in a normal browser (the website). */
export function inTelegram() {
  return !!tg();
}

const NAV = [
  { href: "/#features", label: "Features" },
  { href: "/#how", label: "How it works" },
  { href: "/#trust", label: "Trust" },
  { href: "/#safety", label: "Safety" },
  { href: "/guide", label: "Guide" },
  { href: "/stats", label: "Stats" },
];

function Brand() {
  return (
    <a className="brand" href="/" aria-label="QIEPay home">
      <QieMark />
      <span>
        QIE<span className="brand-pay">Pay</span>
      </span>
    </a>
  );
}

export function SiteHeader() {
  const cfg = useAppConfig();
  const [open, setOpen] = useState(false);
  const path = typeof window !== "undefined" ? window.location.pathname : "/";
  return (
    <header className="site-header">
      <div className="container">
        <Brand />
        <nav className="site-nav" aria-label="Main">
          {NAV.map((n) => (
            <a key={n.href} href={n.href} className={n.href === path ? "active" : undefined}>
              {n.label}
            </a>
          ))}
        </nav>
        <span className="net header-cta">
          <span className="net-dot" />
          {cfg.chainName}
        </span>
        <div className="header-cta">
          <Button onClick={() => openExternal(`https://t.me/${cfg.botUsername}`)}>Open in Telegram</Button>
        </div>
        <button className="menu-btn" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(!open)}>
          <Icon name={open ? "x" : "menu"} size={20} />
        </button>
      </div>
      <nav className={`mobile-nav ${open ? "open" : ""}`} aria-label="Mobile">
        {NAV.map((n) => (
          <a key={n.href} href={n.href} onClick={() => setOpen(false)}>
            {n.label}
          </a>
        ))}
        <Button onClick={() => openExternal(`https://t.me/${cfg.botUsername}`)}>Open @{cfg.botUsername} in Telegram</Button>
      </nav>
    </header>
  );
}

export function SiteFooter() {
  const cfg = useAppConfig();
  const ex = cfg.explorer;
  return (
    <footer className="site-footer">
      <div className="container">
        <div className="footer-brand">
          <Brand />
          <p>Pay anyone in your Telegram groups by QIE ID or @handle. Non-custodial, with a trust check before every payment.</p>
        </div>
        <div>
          <h4>Product</h4>
          <ul>
            <li><a href="/#features">Features</a></li>
            <li><a href="/#how">How it works</a></li>
            <li><a href="/guide">Guide</a></li>
            <li><a href="/guide#faq">FAQ</a></li>
            <li><a href="/stats">Stats</a></li>
          </ul>
        </div>
        <div>
          <h4>Contracts</h4>
          <ul>
            <li>{ex ? <a href={`${ex}/address/${cfg.router}`} target="_blank" rel="noreferrer">PayRouter · {short(cfg.router)}</a> : `PayRouter · ${short(cfg.router)}`}</li>
            <li>{ex ? <a href={`${ex}/address/${cfg.escrow}`} target="_blank" rel="noreferrer">ClaimEscrow · {short(cfg.escrow)}</a> : `ClaimEscrow · ${short(cfg.escrow)}`}</li>
            <li><a href="/guide#safety">How your money is protected</a></li>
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
      </div>
      <div className="legal">
        <div className="container">
          <span>© {new Date().getFullYear()} QIEPay. Built on QIE Blockchain.</span>
          <span>Non-custodial: you sign every payment in your own wallet.</span>
        </div>
      </div>
    </footer>
  );
}

/**
 * Page frame. Inside Telegram: the compact phone layout. In a browser: the full website with
 * header and footer. `width` picks the content width on the website.
 */
export function Shell({ children, width = "narrow" }: { children: ReactNode; width?: "narrow" | "wide" | "full" }) {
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
  return (
    <div className="site">
      <SiteHeader />
      <main className={`site-main ${width}`}>{children}</main>
      <SiteFooter />
    </div>
  );
}
