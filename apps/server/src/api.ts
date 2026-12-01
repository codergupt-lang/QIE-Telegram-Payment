import fs from "node:fs";
import path from "node:path";
import Fastify, { type FastifyInstance, type FastifyRequest } from "fastify";
import cors from "@fastify/cors";
import fastifyStatic from "@fastify/static";
import { isAddress, isHex, type Hex } from "viem";
import { z } from "zod";
import { InitDataError } from "@qiepay/shared/server";
import { tokensFor } from "@qiepay/shared";
import type { Auth, SessionUser } from "./auth.js";
import type { Listener } from "./listener.js";
import { UserError, type Services } from "./services.js";
import { rpcUrls } from "./chain.js";

export interface ApiDeps {
  services: Services;
  auth: Auth;
  listener: Listener;
  botUsername: string;
  miniAppDir?: string;
  logger?: boolean;
}

export async function createApi(d: ApiDeps): Promise<FastifyInstance> {
  const s = d.services;
  const app = Fastify({ logger: d.logger ?? false, trustProxy: true });
  await app.register(cors, { origin: true });

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof UserError) return reply.status(400).send({ error: err.message });
    if (err instanceof InitDataError) return reply.status(401).send({ error: "Please reopen QIEPay from Telegram." });
    if (err instanceof z.ZodError) return reply.status(400).send({ error: "Invalid request." });
    s.log.error({ err: String(err), stack: (err as Error).stack }, "api error");
    return reply.status(500).send({ error: "Something went wrong." });
  });

  const optionalUser = (req: FastifyRequest): SessionUser | null => d.auth.fromHeaders(req.headers);
  const requireUser = (req: FastifyRequest): SessionUser => {
    const u = optionalUser(req);
    if (!u) throw new InitDataError("not signed in");
    return u;
  };

  app.get<{ Querystring: { deep?: string } }>("/api/health", async (req) =>
    req.query.deep ? { ok: true, ...(await s.diagnostics()) } : { ok: true },
  );

  app.get("/api/config", async () => ({
    chainId: s.chain.chain.id,
    chainName: s.chain.chain.name,
    rpcUrl: rpcUrls(s.config, s.chain.chain)[0],
    rpcUrls: rpcUrls(s.config, s.chain.chain),
    explorer: s.chain.chain.blockExplorers?.default.url ?? null,
    router: s.chain.router,
    escrow: s.chain.escrow,
    tokens: tokensFor(s.config.CHAIN_ID),
    walletConnectProjectId: s.config.WALLETCONNECT_PROJECT_ID,
    getQieIdUrl: s.config.GET_QIE_ID_URL,
    botUsername: d.botUsername,
    miniAppShortName: s.config.MINIAPP_SHORT_NAME ?? null,
    claimWindowDays: s.config.CLAIM_WINDOW_DAYS,
    lowTrustScore: s.config.LOW_TRUST_SCORE,
    escrowLimits: s.escrowLimitsCached(),
    publicUrl: s.config.PUBLIC_URL,
  }));

  /** Exchanges Telegram initData for a session token (used by the "open in browser" fallback). */
  app.post("/api/session", async (req) => {
    const user = requireUser(req);
    return { user, token: d.auth.issue(user), link: await s.linkOf(user.id) };
  });

  app.get("/api/me", async (req) => {
    const user = requireUser(req);
    const link = await s.linkOf(user.id);
    if (!link) return { user, link, trust: null, breakdown: null };
    const rep = await s.reputationOf(link.address);
    return {
      user,
      link,
      trust: await s.trustFor(link.address),
      breakdown: rep ? { factors: rep.factors, penalty: rep.penalty, understated: rep.understated } : null,
    };
  });

  app.get<{ Params: { id: string } }>("/api/cards/:id", async (req) => {
    let user: SessionUser | null = null;
    try {
      user = optionalUser(req);
    } catch {
      user = null; // paying doesn't require identity; it only preselects your split share
    }
    return s.plan(req.params.id, user);
  });

  /** The Mini App reports a sent transaction so the card updates without waiting for the poller. */
  app.post("/api/tx", async (req, reply) => {
    const { hash } = z.object({ hash: z.string().refine((h) => isHex(h) && h.length === 66) }).parse(req.body);
    d.listener.processTransaction(hash as Hex).catch((e) => s.log.warn({ err: String(e), hash }, "early tx check failed"));
    return reply.status(202).send({ ok: true });
  });

  app.get<{ Params: { address: string } }>("/api/names/:address", async (req) => {
    if (!isAddress(req.params.address)) throw new UserError("Invalid address.");
    return { names: await s.qieId.namesOf(req.params.address) };
  });

  app.get<{ Params: { subject: string } }>("/api/trust/:subject", async (req) => s.trustFor(req.params.subject));

  app.post("/api/link/challenge", async (req) => {
    const user = requireUser(req);
    const body = z.object({ name: z.string().min(1).max(80), address: z.string() }).parse(req.body);
    if (!isAddress(body.address)) throw new UserError("Invalid wallet address.");
    return s.linkChallenge(user, body.name, body.address);
  });

  app.post("/api/link/verify", async (req) => {
    const user = requireUser(req);
    const body = z
      .object({ nonce: z.string().min(1), signature: z.string().refine(isHex), via: z.enum(["command", "claim"]).optional() })
      .parse(req.body);
    return s.verifyLink(user, body.nonce, body.signature as Hex, body.via);
  });

  app.get("/api/claims", async (req) => {
    const user = requireUser(req);
    return { claims: await s.openClaims(user), link: await s.linkOf(user.id) };
  });

  app.post<{ Params: { id: string } }>("/api/claims/:id/approve", async (req) => {
    const user = requireUser(req);
    const body = z.object({ relay: z.boolean().optional() }).parse(req.body ?? {});
    if (!/^\d+$/.test(req.params.id)) throw new UserError("Invalid claim.");
    return s.approveClaim(user, req.params.id, body.relay ?? true);
  });

  app.get<{ Params: { address: string } }>("/api/deposits/sent/:address", async (req) => {
    if (!isAddress(req.params.address)) throw new UserError("Invalid address.");
    return { deposits: await s.sentDeposits(req.params.address) };
  });

  app.get("/api/stats", async () => ({
    ...(await s.stats()),
    contracts: { router: s.chain.router, escrow: s.chain.escrow },
    explorer: s.chain.chain.blockExplorers?.default.url ?? null,
  }));

  // The Mini App (Next.js static export) is served from the same origin.
  if (d.miniAppDir && fs.existsSync(d.miniAppDir)) {
    await app.register(fastifyStatic, { root: path.resolve(d.miniAppDir), extensions: ["html"] });
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith("/api/")) return reply.status(404).send({ error: "Not found" });
      return reply.sendFile("index.html");
    });
  }

  return app;
}
