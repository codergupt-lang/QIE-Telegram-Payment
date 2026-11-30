"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { openExternal, startParam, tg } from "@/lib/telegram";
import { useAppConfig } from "./Providers";
import { Button } from "./ui";

/**
 * Inside Telegram there is no browser-extension wallet. This opens the same screen in the
 * user's browser (or a wallet's in-app browser), carrying a short-lived session so the
 * user stays signed in as the same Telegram account.
 */
export function OpenInBrowser({ prominent = false }: { prominent?: boolean }) {
  const cfg = useAppConfig();
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!tg()) return null;

  async function url() {
    const { token } = await api.post<{ token: string }>("/api/session");
    const p = startParam();
    return `${cfg.publicUrl.replace(/\/$/, "")}/${p ? `?p=${encodeURIComponent(p)}` : ""}#s=${encodeURIComponent(token)}`;
  }

  return (
    <div className={prominent ? "" : "fallback"}>
      {prominent ? null : <p className="muted small">Using QIE Wallet or a browser extension?</p>}
      <div className="fallback-actions">
        <Button
          variant={prominent ? "primary" : "secondary"}
          size="sm"
          icon="globe"
          busy={busy}
          onClick={async () => {
            setBusy(true);
            try {
              openExternal(await url());
            } finally {
              setBusy(false);
            }
          }}
        >
          Open in browser
        </Button>
        <Button
          variant="secondary"
          size="sm"
          icon={copied ? "check" : "copy"}
          onClick={async () => {
            await navigator.clipboard.writeText(await url());
            setCopied(true);
          }}
        >
          {copied ? "Link copied" : "Copy for QIE Wallet"}
        </Button>
      </div>
    </div>
  );
}
