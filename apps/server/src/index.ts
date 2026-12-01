import path from "node:path";
import { fileURLToPath } from "node:url";
import { Api } from "grammy";
import { loadConfig } from "./config.js";
import { createDb, migrate } from "./db.js";
import { createChain } from "./chain.js";
import { QieIdClient, ReputationClient } from "./identity.js";
import { Services } from "./services.js";
import { Listener } from "./listener.js";
import { Auth } from "./auth.js";
import { createApi } from "./api.js";
import { BOT_COMMANDS, createBot } from "./bot.js";
import { consoleLogger as log } from "./log.js";

async function main() {
  const config = loadConfig();
  const db = createDb(config.DATABASE_URL);
  await migrate(db);

  const chain = createChain(config);
  // The website and API must come up even when the chain's RPC nodes are down; payments and the
  // listener recover on their own once the RPC is back. A wrong chain ID is still a hard error.
  try {
    const remoteChainId = await chain.publicClient.getChainId();
    if (remoteChainId !== config.CHAIN_ID) {
      throw new Error(`RPC is on chain ${remoteChainId}, but CHAIN_ID is ${config.CHAIN_ID}`);
    }
  } catch (e) {
    if (String(e).includes("but CHAIN_ID is")) throw e;
    log.warn({ err: String(e).slice(0, 300) }, "RPC unreachable at startup; starting anyway");
  }

  const api = new Api(config.BOT_TOKEN);
  const me = config.BOT_ENABLED ? await api.getMe() : { username: "qiepay_dev_bot" };
  const services = new Services({
    config,
    db,
    chain,
    api,
    botUsername: me.username,
    qieId: new QieIdClient(config.QIE_ID_API_URL),
    reputation: new ReputationClient(config.REPUTATION_API_URL, config.REPUTATION_API_KEY),
    log,
  });
  const listener = new Listener(services, config.START_BLOCK, config.POLL_INTERVAL_MS);

  const here = path.dirname(fileURLToPath(import.meta.url));
  const server = await createApi({
    services,
    auth: new Auth(config.BOT_TOKEN),
    listener,
    botUsername: me.username,
    miniAppDir: path.resolve(here, "..", config.MINIAPP_DIR),
  });
  await server.listen({ port: config.PORT, host: "0.0.0.0" });
  log.info({ port: config.PORT, chainId: config.CHAIN_ID, bot: me.username }, "QIEPay server started");

  listener.start();

  if (config.BOT_ENABLED) {
    const bot = createBot(config.BOT_TOKEN, services, "id" in me ? (me as never) : undefined);
    await bot.api.setMyCommands(BOT_COMMANDS).catch((e) => log.warn({ err: String(e) }, "setMyCommands failed"));
    // Long polling: simplest on Railway (no public webhook to manage). Only run one instance.
    void bot.start({ drop_pending_updates: false, allowed_updates: ["message", "callback_query"] });
    const stop = async () => {
      listener.stop();
      await bot.stop();
      await server.close();
      await db.end();
      process.exit(0);
    };
    process.once("SIGTERM", stop);
    process.once("SIGINT", stop);
  }
}

main().catch((e) => {
  log.error({ err: String(e), stack: (e as Error).stack }, "fatal");
  process.exit(1);
});
