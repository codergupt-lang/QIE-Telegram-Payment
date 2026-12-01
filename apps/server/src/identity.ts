import { getAddress, type Address } from "viem";

/** QIE ID lookups via QIE's public domain API (no key required). */
export class QieIdClient {
  constructor(private baseUrl: string, private fetchImpl: typeof fetch = fetch) {}

  /** Returns the wallet that owns `name` (e.g. "alex.qie"), or null if it is not registered. */
  async resolve(name: string): Promise<{ owner: Address; domainType: string } | null> {
    const res = await this.fetchImpl(`${this.baseUrl}/api/v1/domains/public/lookup/${encodeURIComponent(name)}`, {
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`QIE ID lookup failed (${res.status})`);
    const body = (await res.json()) as { data?: { owner?: string; domainType?: string } };
    if (!body.data?.owner) return null;
    return { owner: getAddress(body.data.owner), domainType: body.data.domainType ?? "unknown" };
  }

  /** QIE IDs held by a wallet. */
  async namesOf(address: string): Promise<{ domainName: string; domainType: string }[]> {
    const res = await this.fetchImpl(
      `${this.baseUrl}/api/v1/domains/public/resolution/${encodeURIComponent(address)}`,
      { signal: AbortSignal.timeout(10_000) },
    );
    if (res.status === 404) return [];
    if (!res.ok) throw new Error(`QIE ID reverse lookup failed (${res.status})`);
    const body = (await res.json()) as { data?: { domains?: { domainName: string; domainType: string }[] } };
    return body.data?.domains ?? [];
  }
}

export interface Reputation {
  address: Address;
  score: number;
  tier: string; // New · Active · Trusted · Strong · Elite
  penalty: number; // community flags, -2 each, max -20
  verified: boolean; // "Verified QIE ID" (the kyc factor)
  idType?: string;
  understated: boolean; // some factor sources were down
  computedAt: string;
  /** Per-factor points, for showing a user how their score is made up. */
  factors: { factor: string; label: string; weight: number; points: number }[];
}

interface ReputationResponse {
  data: {
    address: string;
    score: number;
    tier: string;
    penalty: number;
    factors: { factor: string; label: string; weight: number; points: number; raw: Record<string, unknown> }[];
    unavailableFactors: string[];
    authErrors: string[];
    computedAt: string;
  };
  resolvedFrom?: { domain: string; owner: string };
}

/** QIE reputation score API (https://reputation.qie.digital). Results are cached in memory briefly. */
export class ReputationClient {
  private cache = new Map<string, { at: number; value: Reputation | null }>();

  constructor(
    private baseUrl: string,
    private apiKey: string,
    private ttlMs = 10 * 60 * 1000,
    private fetchImpl: typeof fetch = fetch,
  ) {}

  /** For diagnostics: the HTTP status the API returns for a known address (no secrets exposed). */
  async ping(): Promise<{ status: number; error?: string }> {
    try {
      const res = await this.fetchImpl(
        `${this.baseUrl}/api/reputation/0x0000000000000000000000000000000000000001/factors`,
        { headers: { "api-key": this.apiKey }, signal: AbortSignal.timeout(20_000) },
      );
      const body = res.ok ? undefined : ((await res.json().catch(() => ({}))) as { error?: { message?: string } });
      return { status: res.status, error: body?.error?.message };
    } catch (e) {
      return { status: 0, error: String(e) };
    }
  }

  /** `subject` is a wallet address or a QIE ID. Returns null when a QIE ID has no owner. */
  async get(subject: string): Promise<Reputation | null> {
    const key = subject.toLowerCase();
    const hit = this.cache.get(key);
    if (hit && Date.now() - hit.at < this.ttlMs) return hit.value;

    const res = await this.fetchImpl(`${this.baseUrl}/api/reputation/${encodeURIComponent(subject)}/factors`, {
      headers: { "api-key": this.apiKey },
      signal: AbortSignal.timeout(20_000),
    });
    if (res.status === 404) {
      this.cache.set(key, { at: Date.now(), value: null });
      return null;
    }
    if (!res.ok) throw new Error(`Reputation API failed (${res.status})`);
    const { data } = (await res.json()) as ReputationResponse;
    const factor = (name: string) => data.factors.find((f) => f.factor === name)?.raw ?? {};
    const value: Reputation = {
      address: getAddress(data.address),
      score: data.score,
      tier: data.tier,
      penalty: data.penalty,
      verified: factor("kyc").kycVerified === true,
      idType: typeof factor("id").idType === "string" ? (factor("id").idType as string) : undefined,
      understated: data.unavailableFactors.length > 0 || data.authErrors.length > 0,
      computedAt: data.computedAt,
      factors: data.factors.map((f) => ({ factor: f.factor, label: f.label, weight: f.weight, points: f.points })),
    };
    this.cache.set(key, { at: Date.now(), value });
    return value;
  }
}

export interface TrustSnapshot {
  score: number | null;
  tier: string | null;
  penalty: number;
  verified: boolean;
  warning: string | null;
}

export function trustSnapshot(rep: Reputation | null, lowScore: number): TrustSnapshot {
  if (!rep) return { score: null, tier: null, penalty: 0, verified: false, warning: "Trust score unavailable" };
  let warning: string | null = null;
  if (rep.penalty > 0) warning = `Flagged by the community (${rep.penalty / 2} report${rep.penalty === 2 ? "" : "s"})`;
  else if (rep.score < lowScore) warning = `Low trust score (${rep.score.toFixed(0)}/100)`;
  return { score: rep.score, tier: rep.tier, penalty: rep.penalty, verified: rep.verified, warning };
}
