"use client";

import { useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import type { Trust } from "@/lib/api";
import { openExternal } from "@/lib/telegram";

// ---------------------------------------------------------------- icons

const PATHS = {
  check: "M20 6 9 17l-5-5",
  shield: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z",
  shieldCheck: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z M9 12l2 2 4-4",
  alert: "M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z M12 9v4 M12 17h.01",
  info: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z M12 16v-4 M12 8h.01",
  copy: "M8 8h12v12H8z M4 16V4h12",
  external: "M15 3h6v6 M10 14 21 3 M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6",
  wallet: "M19 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4 M21 11h-5a2 2 0 0 0 0 4h5v-4Z",
  chevron: "m9 18 6-6-6-6",
  lock: "M5 11h14v10H5z M8 11V7a4 4 0 0 1 8 0v4",
  link: "M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7 M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7",
  send: "m22 2-7 20-4-9-9-4Z M22 2 11 13",
  gift: "M20 12v10H4V12 M2 7h20v5H2z M12 22V7 M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7Z M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7Z",
  receipt: "M4 2v20l3-2 3 2 3-2 3 2 3-2 1 .7V2l-1 .7L16 2l-3 2-3-2-3 2-3-2Z M8 8h8 M8 12h8 M8 16h5",
  hand: "M18 8a2 2 0 0 0-4 0v3 M14 10V4a2 2 0 0 0-4 0v6 M10 10.5V6a2 2 0 0 0-4 0v8a8 8 0 0 0 16 0v-4a2 2 0 0 0-4 0",
  undo: "M9 14 4 9l5-5 M4 9h11a5 5 0 0 1 0 10h-3",
  globe: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z M2 12h20 M12 2a15 15 0 0 1 0 20 M12 2a15 15 0 0 0 0 20",
  chart: "M3 3v18h18 M7 16l4-5 3 3 5-7",
  x: "M18 6 6 18 M6 6l12 12",
  menu: "M4 6h16 M4 12h16 M4 18h16",
  plus: "M12 5v14 M5 12h14",
  arrow: "M5 12h14 M13 6l6 6-6 6",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 18, stroke = 2 }: { name: IconName; size?: number; stroke?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

// ---------------------------------------------------------------- chrome

/** Official QIE spiral mark from the QIE brand kit (unaltered, proportionally resized). */
export function QieMark({ height = 28 }: { height?: number }) {
  return <img src="/brand/qie-mark.png" alt="QIE" style={{ height, width: "auto" }} />;
}

/** Official QIE ID logo (SVG from id.qie.digital, unaltered). */
export function QieIdLogo({ size = 16 }: { size?: number }) {
  return <img src="/brand/qie-id-logo.svg" alt="QIE ID" width={size} height={size} />;
}

export function TopBar({ network = "QIE Mainnet" }: { network?: string }) {
  return (
    <header className="topbar">
      <div className="brand">
        <QieMark />
        <span>
          QIE<span className="brand-pay">Pay</span>
        </span>
      </div>
      <span className="net">
        <span className="net-dot" />
        {network}
      </span>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="footer">
      <span className="footer-line">
        <Icon name="lock" size={13} /> Non-custodial. You sign every payment in your own wallet.
      </span>
      <span className="footer-line">
        Built on <QieMark height={16} /> QIE Blockchain · <a href="/guide">Guide</a>
      </span>
    </footer>
  );
}

export function Centered({ children }: { children: ReactNode }) {
  return <main className="centered">{children}</main>;
}

export function Loading({ label }: { label?: string }) {
  return (
    <Centered>
      <img className="loader" src="/brand/qie-mark.png" alt="" />
      {label ? <p className="muted small">{label}</p> : null}
    </Centered>
  );
}

export function Spinner() {
  return <span className="spinner" aria-label="Loading" />;
}

// ---------------------------------------------------------------- basics

export function Button({
  variant = "primary",
  size,
  busy,
  icon,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost";
  size?: "sm";
  busy?: boolean;
  icon?: IconName;
}) {
  return (
    <button className={`btn btn-${variant}${size ? ` btn-${size}` : ""}`} disabled={busy || props.disabled} {...props}>
      {busy ? <Spinner /> : icon ? <Icon name={icon} /> : null}
      <span>{children}</span>
    </button>
  );
}

export function Card({ title, children, className = "" }: { title?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card ${className}`}>
      {title ? <h2 className="card-title">{title}</h2> : null}
      {children}
    </section>
  );
}

const NOTICE_ICON = { info: "info", warn: "alert", error: "alert", success: "check" } as const;

export function Notice({ tone = "info", children }: { tone?: "info" | "warn" | "error" | "success"; children: ReactNode }) {
  return (
    <div className={`notice notice-${tone}`} role={tone === "error" ? "alert" : undefined}>
      <Icon name={NOTICE_ICON[tone]} size={18} />
      <div className="notice-body">{children}</div>
    </div>
  );
}

export function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="row">
      <span className="row-label">{label}</span>
      <span className="row-value">{children}</span>
    </div>
  );
}

export function short(a: string) {
  return `${a.slice(0, 6)}…${a.slice(-4)}`;
}

export function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      onClick={(e) => {
        e.preventDefault();
        openExternal(href);
      }}
      style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
    >
      {children} <Icon name="external" size={13} />
    </a>
  );
}

export function CopyButton({ value, label = "Copy" }: { value: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      className="copy-btn"
      aria-label={label}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        } catch {
          // clipboard unavailable
        }
      }}
    >
      <Icon name={done ? "check" : "copy"} size={14} />
    </button>
  );
}

// ---------------------------------------------------------------- domain pieces

function initial(label: string) {
  return (label.replace(/^@/, "").trim()[0] ?? "?").toUpperCase();
}

/** Recipient row: avatar, name (with QIE ID chip for .qie names) and wallet. */
export function Person({ label, address, sub }: { label: string; address?: string | null; sub?: ReactNode }) {
  const isQieId = label.endsWith(".qie");
  return (
    <div className="person">
      <div className="avatar" aria-hidden="true">{initial(label)}</div>
      <div className="person-main">
        <div className="person-name">
          {label}
          {isQieId ? (
            <span className="qieid-chip">
              <QieIdLogo /> QIE ID
            </span>
          ) : null}
        </div>
        {address ? (
          <div className="person-sub">
            <span className="mono">{short(address)}</span>
            <CopyButton value={address} label="Copy wallet address" />
          </div>
        ) : sub ? (
          <div className="person-sub">{sub}</div>
        ) : null}
      </div>
    </div>
  );
}

/** Verified status and QIE reputation score, shown before anyone signs. */
export function TrustPanel({ trust }: { trust: Trust | null }) {
  if (!trust) return null;
  const score = trust.score;
  return (
    <div className="trust">
      <div className="trust-row">
        <span className="trust-label">
          <Icon name={trust.verified ? "shieldCheck" : "shield"} size={16} />
          {trust.verified ? <span className="verified">Verified QIE ID</span> : <span className="unverified">Not verified</span>}
        </span>
        {trust.tier ? <span className="tier">{trust.tier}</span> : null}
      </div>
      <div className="trust-row">
        <span className="trust-label">QIE trust score</span>
        <span className="trust-score">
          {score === null ? "Unavailable" : <>{score.toFixed(0)} <small>/ 100</small></>}
        </span>
      </div>
      {score !== null ? (
        <div className={`meter ${trust.warning ? "meter-warn" : ""}`} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={score}>
          <span style={{ width: `${Math.max(3, Math.min(100, score))}%` }} />
        </div>
      ) : null}
    </div>
  );
}

export function Steps({ steps, current }: { steps: string[]; current: number }) {
  return (
    <div className="steps" aria-label={`Step ${current + 1} of ${steps.length}`}>
      {steps.map((s, i) => (
        <div key={s} className={`step ${i < current ? "done" : i === current ? "active" : ""}`}>
          <div className="step-bar" />
          {s}
        </div>
      ))}
    </div>
  );
}

export function Success({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="success">
      <div className="success-mark">
        <Icon name="check" size={32} stroke={2.5} />
      </div>
      <h2>{title}</h2>
      {children}
    </div>
  );
}

/** Turns wallet and contract errors into something readable. */
export function errorText(e: unknown): string {
  const err = e as { shortMessage?: string; message?: string; name?: string; code?: number };
  const msg = err?.shortMessage ?? err?.message ?? String(e);
  if (err?.name === "UserRejectedRequestError" || err?.code === 4001 || /rejected|denied/i.test(msg)) {
    return "You cancelled the request in your wallet.";
  }
  if (/insufficient funds/i.test(msg)) return "Not enough QIE in this wallet to cover the payment and gas.";
  return msg.split("\n")[0]!.slice(0, 220);
}
