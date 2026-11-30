// Minimal typing for the Telegram Mini App SDK loaded from telegram.org (window.Telegram.WebApp).
export interface TelegramWebApp {
  initData: string;
  initDataUnsafe: { start_param?: string; user?: { id: number; username?: string; first_name: string } };
  ready(): void;
  expand(): void;
  close(): void;
  openLink(url: string, options?: { try_instant_view?: boolean }): void;
  openTelegramLink(url: string): void;
  colorScheme: "light" | "dark";
  HapticFeedback?: { notificationOccurred(type: "error" | "success" | "warning"): void };
}

declare global {
  interface Window {
    Telegram?: { WebApp?: TelegramWebApp };
  }
}

export function tg(): TelegramWebApp | null {
  if (typeof window === "undefined") return null;
  const app = window.Telegram?.WebApp;
  return app && app.initData ? app : null;
}

const SESSION_KEY = "qiepay.session";

/** Picks up a session token passed in the URL fragment by the "open in browser" fallback. */
export function captureSessionFromHash() {
  if (typeof window === "undefined") return;
  const m = window.location.hash.match(/(?:^#|&)s=([^&]+)/);
  if (!m) return;
  try {
    sessionStorage.setItem(SESSION_KEY, decodeURIComponent(m[1]!));
  } catch {
    // storage unavailable; the token only lives for this page view
    (window as unknown as { __qiepaySession?: string }).__qiepaySession = decodeURIComponent(m[1]!);
  }
  history.replaceState(null, "", window.location.pathname + window.location.search);
}

function sessionToken(): string | null {
  try {
    return sessionStorage.getItem(SESSION_KEY);
  } catch {
    return (window as unknown as { __qiepaySession?: string }).__qiepaySession ?? null;
  }
}

export function authHeaders(): Record<string, string> {
  const app = tg();
  if (app) return { "x-telegram-init-data": app.initData };
  const token = sessionToken();
  return token ? { authorization: `Bearer ${token}` } : {};
}

export function isSignedIn(): boolean {
  return Object.keys(authHeaders()).length > 0;
}

/** Start parameter: from Telegram (t.me/bot/app?startapp=...) or ?p=... on the web. */
export function startParam(): string | null {
  const fromTg = tg()?.initDataUnsafe.start_param;
  if (fromTg) return fromTg;
  if (typeof window === "undefined") return null;
  const q = new URLSearchParams(window.location.search);
  return q.get("p") ?? q.get("tgWebAppStartParam");
}

export function openExternal(url: string) {
  const app = tg();
  if (app) app.openLink(url);
  else window.open(url, "_blank", "noopener");
}

export function haptic(type: "error" | "success" | "warning") {
  tg()?.HapticFeedback?.notificationOccurred(type);
}
