// Node-only helpers (uses node:crypto). Import from "@qiepay/shared/server".
import { createHmac, timingSafeEqual } from "node:crypto";

export interface TelegramUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  language_code?: string;
  is_premium?: boolean;
}

export interface VerifiedInitData {
  user: TelegramUser;
  authDate: Date;
  startParam?: string;
  chatInstance?: string;
}

export class InitDataError extends Error {}

/**
 * Validates Telegram Mini App initData as described in
 * https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
 */
export function verifyInitData(initData: string, botToken: string, maxAgeSeconds = 24 * 60 * 60, now = Date.now()): VerifiedInitData {
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) throw new InitDataError("initData has no hash");
  params.delete("hash");

  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");
  const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
  const expected = createHmac("sha256", secret).update(dataCheckString).digest();
  const given = Buffer.from(hash, "hex");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    throw new InitDataError("initData signature is invalid");
  }

  const authDate = Number(params.get("auth_date"));
  if (!Number.isFinite(authDate) || authDate <= 0) throw new InitDataError("initData has no auth_date");
  if (now / 1000 - authDate > maxAgeSeconds) throw new InitDataError("initData has expired");

  const userJson = params.get("user");
  if (!userJson) throw new InitDataError("initData has no user");
  const user = JSON.parse(userJson) as TelegramUser;
  if (typeof user.id !== "number") throw new InitDataError("initData user has no id");

  return {
    user,
    authDate: new Date(authDate * 1000),
    startParam: params.get("start_param") ?? undefined,
    chatInstance: params.get("chat_instance") ?? undefined,
  };
}

/** Builds a valid initData string. Used by tests and local development only. */
export function signInitDataForTesting(fields: Record<string, string>, botToken: string): string {
  const params = new URLSearchParams(fields);
  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");
  const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
  params.set("hash", createHmac("sha256", secret).update(dataCheckString).digest("hex"));
  return params.toString();
}
