/**
 * End-to-end: real contracts on a local Hardhat node, real Postgres, the real bot handlers,
 * a fake Telegram API, and stubbed QIE ID / reputation lookups. Transactions are sent the way
 * the Mini App sends them, from the server's payment plans.
 *
 * Needs: Postgres at TEST_DATABASE_URL (default postgres://qiepay:qiepay@localhost/qiepay_test)
 * and the contracts compiled (pnpm --filter @qiepay/contracts build).
 */
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createPublicClient, createWalletClient, getAddress, http, parseEther, zeroAddress, type Address, type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { Api, type Bot } from "grammy";
import type { Update } from "grammy/types";
import { claimEscrowAbi, payRouterAbi } from "@qiepay/shared";
import { loadConfig } from "../src/config.js";
import { createDb, migrate, type Db } from "../src/db.js";
import { createChain, localChain } from "../src/chain.js";
import { Services, type PlannedCall } from "../src/services.js";
import { Listener } from "../src/listener.js";
import { createBot } from "../src/bot.js";
import { Auth } from "../src/auth.js";
import { createApi } from "../src/api.js";
import { silentLogger } from "../src/log.js";
import type { QieIdClient, ReputationClient, Reputation } from "../src/identity.js";
import { signInitDataForTesting } from "@qiepay/shared/server";

const here = path.dirname(fileURLToPath(import.meta.url));
const contractsDir = path.resolve(here, "../../../contracts");
const PORT = 8547;
const RPC = `http://127.0.0.1:${PORT}`;
const DB_URL = process.env.TEST_DATABASE_URL ?? "postgres://qiepay:qiepay@localhost/qiepay_test";
const BOT_TOKEN = "123456:TEST_TOKEN";

const KEYS = {
  deployer: "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80",
  signer: "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
  alice: "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a",
  alex: "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6",
  rahul: "0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a",
  bob: "0x8b3a350cf5c34c9194ca85829a2df0ec3153be0318b5e2d3348e872092edffba",
} as const;
const acct = Object.fromEntries(Object.entries(KEYS).map(([k, v]) => [k, privateKeyToAccount(v)])) as Record<
  keyof typeof KEYS,
  ReturnType<typeof privateKeyToAccount>
>;

const USERS = {
  alice: { id: 1001, username: "alice_q", first_name: "Alice", is_bot: false },
  alex: { id: 1002, username: "alex_q", first_name: "Alex", is_bot: false },
  rahul: { id: 1003, username: "rahul_q", first_name: "Rahul", is_bot: false },
  bob: { id: 1004, username: "bob_q", first_name: "Bob", is_bot: false },
};
const GROUP = { id: -100777, type: "supergroup" as const, title: "QIE Builders" };

const chain = localChain(31337, RPC);
const publicClient = createPublicClient({ chain, transport: http(RPC) });
const wallet = (k: keyof typeof KEYS) => createWalletClient({ chain, transport: http(RPC), account: acct[k] });

let node: ChildProcess;
let db: Db;
let services: Services;
let listener: Listener;
let bot: Bot;
let router: Address;
let escrow: Address;
const calls: { method: string; payload: Record<string, unknown> }[] = [];
let nextMessageId = 500;

// Names registered in our fake QIE ID service.
const names: Record<string, Address> = {
  "alex.qie": acct.alex.address,
  "rahul.qie": acct.rahul.address,
  "alice.qie": acct.alice.address,
  "scam.qie": acct.bob.address,
};
const reputations: Record<string, Partial<Reputation>> = {
  [acct.alex.address]: { score: 72, tier: "Strong", verified: true, penalty: 0 },
  [acct.bob.address]: { score: 12, tier: "New", verified: false, penalty: 4 },
};

function fakeApi(api: Api) {
  api.config.use(async (_prev, method, payload) => {
    calls.push({ method, payload: payload as Record<string, unknown> });
    const p = payload as Record<string, unknown>;
    const result =
      method === "sendMessage"
        ? { message_id: nextMessageId++, date: 0, chat: { id: p.chat_id, type: "supergroup" }, text: p.text }
        : true;
    return { ok: true, result } as never;
  });
  return api;
}

async function waitForNode() {
  for (let i = 0; i < 120; i++) {
    try {
      await publicClient.getChainId();
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  throw new Error("hardhat node did not start");
}

function artifact(name: string) {
  const a = JSON.parse(fs.readFileSync(path.join(contractsDir, "artifacts/contracts", `${name}.sol`, `${name}.json`), "utf8"));
  return { abi: a.abi, bytecode: a.bytecode as Hex };
}

async function deploy() {
  const w = wallet("deployer");
  const esc = artifact("ClaimEscrow");
  const h1 = await w.deployContract({ ...esc, args: [acct.deployer.address, acct.signer.address, 14n * 86400n] });
  escrow = (await publicClient.waitForTransactionReceipt({ hash: h1 })).contractAddress!;
  const rt = artifact("PayRouter");
  const h2 = await w.deployContract({ ...rt, args: [escrow] });
  router = (await publicClient.waitForTransactionReceipt({ hash: h2 })).contractAddress!;
  for (const [fn, args] of [
    ["setRouter", [router]],
    ["setTokenLimits", [zeroAddress, parseEther("100"), parseEther("1000")]],
  ] as const) {
    const h = await w.writeContract({ address: escrow, abi: claimEscrowAbi, functionName: fn, args: args as never });
    await publicClient.waitForTransactionReceipt({ hash: h });
  }
}

let updateId = 1;
function command(from: (typeof USERS)[keyof typeof USERS], text: string, replyTo?: (typeof USERS)[keyof typeof USERS]): Update {
  const cmdLen = text.split(" ")[0]!.length;
  return {
    update_id: updateId++,
    message: {
      message_id: updateId * 10,
      date: Math.floor(Date.now() / 1000),
      chat: GROUP,
      from,
      text,
      entities: [{ type: "bot_command", offset: 0, length: cmdLen }],
      ...(replyTo
        ? { reply_to_message: { message_id: 1, date: 0, chat: GROUP, from: replyTo, text: "great answer!" } as never }
        : {}),
    },
  } as Update;
}

/** Runs a bot command and returns the id of the card it posted. */
async function post(from: (typeof USERS)[keyof typeof USERS], text: string, replyTo?: (typeof USERS)[keyof typeof USERS]) {
  const before = calls.length;
  await bot.handleUpdate(command(from, text, replyTo));
  const sent = calls.slice(before).filter((c) => c.method === "sendMessage");
  expect(sent.length, `no reply to ${text}`).toBeGreaterThan(0);
  const last = sent[sent.length - 1]!;
  const markup = JSON.stringify(last.payload.reply_markup ?? {});
  const m = markup.match(/c_([A-Za-z0-9_-]{12})/);
  return { text: String(last.payload.text), cardId: m?.[1] ?? null };
}

/** Sends a planned contract call, as the Mini App does. */
async function send(who: keyof typeof KEYS, call: PlannedCall): Promise<Hex> {
  const w = wallet(who);
  const value = call.payment.token === zeroAddress ? BigInt(call.payment.amount) : 0n;
  const payment = { ...call.payment, amount: BigInt(call.payment.amount) };
  const hash =
    call.fn === "pay"
      ? await w.writeContract({ address: router, abi: payRouterAbi, functionName: "pay", args: [payment as never], value })
      : await w.writeContract({ address: router, abi: payRouterAbi, functionName: "payToHandle", args: [payment as never], value });
  await publicClient.waitForTransactionReceipt({ hash });
  return hash;
}

async function linkUser(user: (typeof USERS)[keyof typeof USERS], key: keyof typeof KEYS, name: string, via?: "claim") {
  const session = { id: user.id, username: user.username, firstName: user.first_name };
  const ch = await services.linkChallenge(session, name, acct[key].address);
  const signature = await acct[key].signMessage({ message: ch.message });
  return services.verifyLink(session, ch.nonce, signature, via);
}

function lastEdit(cardMessageText: (t: string) => boolean) {
  return calls.filter((c) => c.method === "editMessageText").map((c) => String(c.payload.text)).reverse().find(cardMessageText);
}

beforeAll(async () => {
  node = spawn("npx", ["hardhat", "node", "--port", String(PORT)], { cwd: contractsDir, stdio: "ignore" });
  await waitForNode();
  await deploy();

  db = createDb(DB_URL);
  await db.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  await migrate(db);

  const config = loadConfig({
    BOT_TOKEN, DATABASE_URL: DB_URL, CHAIN_ID: "31337", RPC_URL: RPC, PAY_ROUTER_ADDRESS: router,
    CLAIM_ESCROW_ADDRESS: escrow, CLAIM_SIGNER_PRIVATE_KEY: KEYS.signer, REPUTATION_API_KEY: "test",
    PUBLIC_URL: "https://qiepay.test", MINIAPP_SHORT_NAME: "pay", POLL_INTERVAL_MS: "100",
  });
  const qieId = {
    resolve: async (n: string) => (names[n] ? { owner: getAddress(names[n]!), domainType: "free" } : null),
    namesOf: async (a: string) =>
      Object.entries(names).filter(([, v]) => v.toLowerCase() === a.toLowerCase()).map(([k]) => ({ domainName: k, domainType: "free" })),
  } as unknown as QieIdClient;
  const reputation = {
    get: async (subject: string) => ({
      address: getAddress(subject), score: 40, tier: "Active", penalty: 0, verified: false, understated: false,
      computedAt: "", ...reputations[getAddress(subject)],
    }),
  } as unknown as ReputationClient;

  const api = fakeApi(new Api(BOT_TOKEN));
  services = new Services({ config, db, chain: createChain(config), api, botUsername: "qiepay_bot", qieId, reputation, log: silentLogger });
  listener = new Listener(services, 0n, 100);
  bot = createBot(BOT_TOKEN, services, {
    id: 42, is_bot: true, first_name: "QIEPay", username: "qiepay_bot", can_join_groups: true,
    can_read_all_group_messages: false, supports_inline_queries: false, can_connect_to_business: false,
    has_main_web_app: true,
  } as never);
  fakeApi(bot.api);

  // Everyone says hi so the bot knows their numeric ids (except rahul, who is new).
  for (const u of [USERS.alice, USERS.alex, USERS.bob]) await bot.handleUpdate(command(u, "/help"));
}, 120_000);

afterAll(async () => {
  await db?.end();
  node?.kill();
});

describe("QIEPay end to end", () => {
  it("/pay name.qie: card shows trust, payment lands, card turns Paid", async () => {
    const { text, cardId } = await post(USERS.alice, "/pay alex.qie 10 QIE dinner");
    expect(text).toContain("alex.qie");
    expect(text).toContain("✅ Verified");
    expect(text).toContain("Trust 72/100 (Strong)");
    expect(cardId).toBeTruthy();

    const plan = await services.plan(cardId!, null);
    expect(plan.call?.fn).toBe("pay");
    const before = await publicClient.getBalance({ address: acct.alex.address });
    await send("alice", plan.call!);
    await listener.tick();

    expect((await services.card(cardId!))!.status).toBe("paid");
    expect(await publicClient.getBalance({ address: acct.alex.address })).toBe(before + parseEther("10"));
    expect(lastEdit((t) => t.includes("dinner"))).toContain("✅ <b>Paid</b> by alice.qie");
  });

  it("warns on low-trust or flagged names", async () => {
    const { text } = await post(USERS.alice, "/pay scam.qie 1");
    expect(text).toContain("Flagged by the community (2 reports)");
    const unknown = await post(USERS.alice, "/pay nobody.qie 1");
    expect(unknown.text).toContain("nobody.qie is not a registered QIE ID");
  });

  it("ignores spoofed payments that reuse a card ref but pay someone else", async () => {
    const { cardId } = await post(USERS.alice, "/pay alex.qie 3 QIE spoof-test");
    const plan = await services.plan(cardId!, null);
    if (plan.call?.fn !== "pay") throw new Error("expected pay");
    await send("bob", { fn: "pay", payment: { ...plan.call.payment, to: acct.bob.address } });
    await listener.tick();
    expect((await services.card(cardId!))!.status).toBe("open");
  });

  it("/pay @newuser goes to escrow; they link a QIE ID and claim without gas", async () => {
    const { text, cardId } = await post(USERS.alice, "/pay @rahul_q 5 QIE welcome");
    expect(text).toContain("no QIE ID linked yet");
    const plan = await services.plan(cardId!, null);
    expect(plan.call?.fn).toBe("payToHandle");
    await send("alice", plan.call!);
    await listener.tick();

    const card = (await services.card(cardId!))!;
    expect(card.status).toBe("escrowed");
    const announce = calls.filter((c) => c.method === "sendMessage").map((c) => String(c.payload.text)).pop();
    expect(announce).toContain("@rahul_q, you have <b>5 QIE</b> waiting");

    // Rahul opens the Mini App (Telegram identity), has no link yet, so claiming is refused.
    const rahul = { id: USERS.rahul.id, username: USERS.rahul.username, firstName: "Rahul" };
    const claims = await services.openClaims(rahul);
    expect(claims).toHaveLength(1);
    await expect(services.approveClaim(rahul, claims[0]!.depositId)).rejects.toThrow(/Link a QIE ID first/);

    // Someone else can't claim it.
    await expect(
      services.approveClaim({ id: USERS.bob.id, username: USERS.bob.username, firstName: "Bob" }, claims[0]!.depositId),
    ).rejects.toThrow(/isn't addressed to you/);

    // He links rahul.qie (proving wallet ownership) and claims; the bot relays the tx.
    await linkUser(USERS.rahul, "rahul", "rahul.qie", "claim");
    const before = await publicClient.getBalance({ address: acct.rahul.address });
    const res = await services.approveClaim(rahul, claims[0]!.depositId);
    expect(res.txHash).toBeTruthy();
    await publicClient.waitForTransactionReceipt({ hash: res.txHash! });
    await listener.tick();

    expect(await publicClient.getBalance({ address: acct.rahul.address })).toBe(before + parseEther("5"));
    expect((await services.card(cardId!))!.status).toBe("claimed");
    expect(lastEdit((t) => t.includes("welcome"))).toContain("Claimed</b> by @rahul_q (<b>rahul.qie</b>)");
    const stats = await services.stats();
    expect(stats.linkedViaClaim).toBe(1);
    expect(stats.claims).toBe(1);
  });

  it("linking requires owning the name", async () => {
    const session = { id: USERS.bob.id, username: USERS.bob.username, firstName: "Bob" };
    await expect(services.linkChallenge(session, "alex.qie", acct.bob.address)).rejects.toThrow(/doesn't own alex.qie/);
    // A signature from a different wallet is rejected.
    const ch = await services.linkChallenge(session, "scam.qie", acct.bob.address);
    const wrongSig = await acct.alice.signMessage({ message: ch.message });
    await expect(services.verifyLink(session, ch.nonce, wrongSig)).rejects.toThrow(/doesn't match/);
  });

  it("/tip as a reply pays the author's linked QIE ID", async () => {
    await linkUser(USERS.alex, "alex", "alex.qie");
    const { text, cardId } = await post(USERS.bob, "/tip 2", USERS.alex);
    expect(text).toContain("🎁 <b>Tip</b>");
    expect(text).toContain("@alex_q (<b>alex.qie</b>)");
    await send("bob", (await services.plan(cardId!, null)).call!);
    await listener.tick();
    expect((await services.card(cardId!))!.status).toBe("paid");
  });

  it("/split: shares tick off as people pay, then the card completes", async () => {
    await linkUser(USERS.alice, "alice", "alice.qie");
    const { text, cardId } = await post(USERS.alice, "/split 30 QIE @alex_q @bob_q goa villa");
    expect(text).toContain("3 people · <b>10 QIE each</b>");

    const asAlex = await services.plan(cardId!, { id: USERS.alex.id, username: USERS.alex.username, firstName: "Alex" });
    const alexShare = asAlex.shares!.find((s) => s.mine)!;
    expect(alexShare.username).toBe("alex_q");
    await send("alex", alexShare.call!);
    await listener.tick();
    expect(lastEdit((t) => t.includes("goa villa"))).toContain("1 of 2 paid");

    const bobShare = (await services.plan(cardId!, null)).shares!.find((s) => s.username === "bob_q")!;
    await send("bob", bobShare.call!);
    await listener.tick();
    expect((await services.card(cardId!))!.status).toBe("paid");
    expect(lastEdit((t) => t.includes("goa villa"))).toContain("Everyone has paid");
  });

  it("/request: anyone can pay it", async () => {
    const { cardId } = await post(USERS.alice, "/request 4 QIE tickets");
    await send("bob", (await services.plan(cardId!, null)).call!);
    await listener.tick();
    expect((await services.card(cardId!))!.status).toBe("paid");
  });

  it("only the creator can cancel a card", async () => {
    const { cardId } = await post(USERS.alice, "/pay alex.qie 1 QIE cancel-me");
    await expect(services.cancelCard(cardId!, USERS.bob.id)).rejects.toThrow(/Only the person/);
    expect((await services.cancelCard(cardId!, USERS.alice.id)).status).toBe("cancelled");
  });

  it("HTTP API: initData auth, payment plan, stats", async () => {
    const app = await createApi({ services, auth: new Auth(BOT_TOKEN), listener, botUsername: "qiepay_bot" });
    const initData = signInitDataForTesting(
      { auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id: USERS.rahul.id, first_name: "Rahul", username: USERS.rahul.username }) },
      BOT_TOKEN,
    );
    const me = await app.inject({ method: "GET", url: "/api/me", headers: { "x-telegram-init-data": initData } });
    expect(me.json().link.name).toBe("rahul.qie");
    const bad = await app.inject({ method: "GET", url: "/api/me", headers: { "x-telegram-init-data": initData.replace("Rahul", "Evil") } });
    expect(bad.statusCode).toBe(401);
    const session = await app.inject({ method: "POST", url: "/api/session", headers: { "x-telegram-init-data": initData } });
    const token = session.json().token;
    const claims = await app.inject({ method: "GET", url: "/api/claims", headers: { authorization: `Bearer ${token}` } });
    expect(claims.statusCode).toBe(200);
    const stats = (await app.inject({ method: "GET", url: "/api/stats" })).json();
    expect(stats.payments).toBeGreaterThanOrEqual(6);
    const missing = await app.inject({ method: "GET", url: "/api/cards/nope" });
    expect(missing.statusCode).toBe(400);
    await app.close();
  });
});
