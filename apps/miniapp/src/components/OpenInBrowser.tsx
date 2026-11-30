"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { openExternal, startParam, tg } from "@/lib/telegram";
import { useAppConfig } from "./Providers";

/**
 * Inside Telegram there is no browser-extension wallet. This opens the same screen in the
 * user's browser (or a wallet's in-app browser), carrying a short-lived session so the
 * user stays signed in as the same Telegram account.
 */
export function OpenInBrowser() {
  const cfg = useAppConfig();
  const [copied, setCopied] = useState(false);
  if (!tg()) return null;

  async function url() {
    const { token } = await api.post<{ token: string }>("/api/session");
    const p = startParam();
    return `${cfg.publicUrl.replace(/\/$/, "")}/${p ? `?p=${encodeURIComponent(p)}` : ""}#s=${encodeURIComponent(token)}`;
  }

  return (
    <div className="fallback">
      <p className="muted small">Using QIE Wallet or a browser extension?</p>
      <div className="fallback-actions">
        <button className="link-btn" onClick={async () => openExternal(await url())}>
          Open in browser
        </button>
        <button
          className="link-btn"
          onClick={async () => {
            await navigator.clipboard.writeText(await url());
            setCopied(true);
          }}
        >
          {copied ? "Link copied" : "Copy link for QIE Wallet"}
        </button>
      </div>
    </div>
  );
}
