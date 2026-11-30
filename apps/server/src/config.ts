import { z } from "zod";
import { isAddress, isHex, type Address, type Hex } from "viem";

const address = z.string().refine(isAddress, "must be a 0x address").transform((s) => s as Address);
const privateKey = z
  .string()
  .refine((s) => isHex(s) && s.length === 66, "must be a 0x-prefixed 32-byte hex key")
  .transform((s) => s as Hex);

const schema = z.object({
  BOT_TOKEN: z.string().min(10),
  DATABASE_URL: z.string().min(1),
  CHAIN_ID: z.coerce.number().int().default(1990),
  RPC_URL: z.string().url().optional(),
  PAY_ROUTER_ADDRESS: address,
  CLAIM_ESCROW_ADDRESS: address,
  /** Key that signs ClaimEscrow approvals. Must match the contract's claimSigner. Holds no funds. */
  CLAIM_SIGNER_PRIVATE_KEY: privateKey,
  /** Block the contracts were deployed at; the event listener starts here on first run. */
  START_BLOCK: z.coerce.bigint().default(0n),
  REPUTATION_API_URL: z.string().url().default("https://reputation.qie.digital"),
  REPUTATION_API_KEY: z.string().min(1),
  QIE_ID_API_URL: z.string().url().default("https://sdk-live.qie.digital"),
  /** Public https URL where this server (and the Mini App) is reachable, e.g. https://qiepay.up.railway.app */
  PUBLIC_URL: z.string().url(),
  /** Mini App short name from BotFather /newapp. Needed for Mini App buttons in groups. */
  MINIAPP_SHORT_NAME: z.string().optional(),
  WALLETCONNECT_PROJECT_ID: z.string().default(""),
  /** Where "Get your QIE ID" points. Swap for your hosted reseller link once you're a QIE ID partner. */
  GET_QIE_ID_URL: z.string().url().default("https://id.qie.digital"),
  LOW_TRUST_SCORE: z.coerce.number().default(30),
  CLAIM_WINDOW_DAYS: z.coerce.number().default(14),
  PORT: z.coerce.number().default(3000),
  POLL_INTERVAL_MS: z.coerce.number().default(4000),
  /** Directory with the built Mini App (Next.js static export). */
  MINIAPP_DIR: z.string().default("../miniapp/out"),
  /** Set to "false" to run the API without the Telegram bot (local Mini App development). */
  BOT_ENABLED: z
    .enum(["true", "false"])
    .default("true")
    .transform((v) => v === "true"),
});

export type Config = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Invalid configuration:\n${issues}`);
  }
  return parsed.data;
}
