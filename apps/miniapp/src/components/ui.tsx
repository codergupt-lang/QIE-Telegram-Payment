"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";
import type { Trust } from "@/lib/api";
import { openExternal } from "@/lib/telegram";

export function Centered({ children }: { children: ReactNode }) {
  return <main className="centered">{children}</main>;
}

export function Spinner() {
  return <span className="spinner" aria-label="Loading" />;
}

export function Button({
  variant = "primary",
  busy,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "danger"; busy?: boolean }) {
  return (
    <button className={`btn btn-${variant}`} disabled={busy || props.disabled} {...props}>
      {busy ? <Spinner /> : null}
      <span>{children}</span>
    </button>
  );
}

export function Panel({ title, children }: { title?: ReactNode; children: ReactNode }) {
  return (
    <section className="panel">
      {title ? <h2>{title}</h2> : null}
      {children}
    </section>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "warn" | "error" | "success"; children: ReactNode }) {
  return <div className={`notice notice-${tone}`}>{children}</div>;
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
    >
      {children}
    </a>
  );
}

export function TrustBadge({ trust }: { trust: Trust | null }) {
  if (!trust) return null;
  return (
    <div className="trust">
      <span className={`badge ${trust.verified ? "badge-ok" : "badge-muted"}`}>
        {trust.verified ? "✓ Verified" : "Not verified"}
      </span>
      {trust.score === null ? (
        <span className="badge badge-muted">Trust score unavailable</span>
      ) : (
        <span className={`badge ${trust.warning ? "badge-warn" : "badge-ok"}`}>
          Trust {trust.score.toFixed(0)}/100 · {trust.tier}
        </span>
      )}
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
