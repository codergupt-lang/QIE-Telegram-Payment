import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { InitDataError, verifyInitData } from "@qiepay/shared/server";

export interface SessionUser {
  id: number;
  username?: string;
  firstName: string;
}

/**
 * Short-lived session tokens, issued after the Mini App's initData is verified.
 * They let the "open in browser" fallback (outside Telegram, where there is no initData)
 * act as the same Telegram user.
 */
export class Auth {
  private key: Buffer;

  constructor(private botToken: string, private ttlSeconds = 60 * 60) {
    this.key = createHash("sha256").update(`qiepay-session:${botToken}`).digest();
  }

  fromInitData(initData: string): SessionUser {
    const { user } = verifyInitData(initData, this.botToken);
    return { id: user.id, username: user.username, firstName: user.first_name };
  }

  issue(user: SessionUser): string {
    const body = Buffer.from(
      JSON.stringify({ ...user, exp: Math.floor(Date.now() / 1000) + this.ttlSeconds }),
    ).toString("base64url");
    return `${body}.${createHmac("sha256", this.key).update(body).digest("base64url")}`;
  }

  fromToken(token: string): SessionUser {
    const [body, sig] = token.split(".");
    if (!body || !sig) throw new InitDataError("malformed session token");
    const expected = createHmac("sha256", this.key).update(body).digest();
    const given = Buffer.from(sig, "base64url");
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
      throw new InitDataError("invalid session token");
    }
    const data = JSON.parse(Buffer.from(body, "base64url").toString()) as SessionUser & { exp: number };
    if (data.exp < Date.now() / 1000) throw new InitDataError("session expired");
    return { id: data.id, username: data.username, firstName: data.firstName };
  }

  /** Reads `x-telegram-init-data` or `authorization: Bearer <token>`. */
  fromHeaders(headers: Record<string, string | string[] | undefined>): SessionUser | null {
    const initData = headers["x-telegram-init-data"];
    if (typeof initData === "string" && initData) return this.fromInitData(initData);
    const authz = headers["authorization"];
    if (typeof authz === "string" && authz.startsWith("Bearer ")) return this.fromToken(authz.slice(7));
    return null;
  }
}
