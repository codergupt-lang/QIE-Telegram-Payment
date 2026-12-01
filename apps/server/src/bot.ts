import { Bot, GrammyError, InlineKeyboard, type Context } from "grammy";
import type { UserFromGetMe } from "grammy/types";
import {
  USAGE, parsePay, parseRequest, parseSplit, parseTip, tokensFor,
} from "@qiepay/shared";
import type { Services } from "./services.js";
import { UserError, displayName, type Creator } from "./services.js";
import { esc } from "./render.js";
import type { Card } from "./types.js";

const HELP = [
  "<b>QIEPay</b> sends crypto to anyone in this chat by QIE ID or @handle. The bot never holds your funds: you sign every payment in your own wallet.",
  "",
  `💸 <code>${USAGE.pay}</code>`,
  `🎁 ${esc(USAGE.tip)}`,
  `🧾 <code>${USAGE.split}</code>`,
  `🙋 <code>${USAGE.request}</code>`,
  "",
  "🔗 /link: prove you own a QIE ID so people can pay your @handle",
  "👤 /me: your linked QIE ID and trust score",
  "📊 /stats: QIEPay usage",
  "",
  "Every card shows the recipient's verified status and trust score before anyone signs.",
  "📖 /guide: every feature explained in detail",
].join("\n");

export function createBot(token: string, s: Services, botInfo?: UserFromGetMe): Bot {
  const bot = new Bot(token, botInfo ? { botInfo } : undefined);
  const chainId = s.config.CHAIN_ID;

  // Remember who we've seen so @handles can be matched to numeric Telegram ids.
  bot.use(async (ctx, next) => {
    const seen = [ctx.from, ctx.message?.reply_to_message?.from].filter((u) => u && !u.is_bot);
    await Promise.all(seen.map((u) => s.recordUser(u!).catch(() => {})));
    await next();
  });

  const creatorOf = (ctx: Context): Creator => ({
    id: ctx.from!.id,
    username: ctx.from!.username,
    firstName: ctx.from!.first_name,
  });
  const chatOf = (ctx: Context) => ({ id: ctx.chat!.id, title: "title" in ctx.chat! ? ctx.chat.title : undefined });

  async function postCard(ctx: Context, card: Card) {
    const { text, keyboard } = await s.render(card);
    const msg = await ctx.reply(text, {
      parse_mode: "HTML",
      reply_markup: keyboard,
      link_preview_options: { is_disabled: true },
    });
    await s.setMessageId(card.id, msg.message_id);
  }

  async function run(ctx: Context, fn: () => Promise<void>) {
    try {
      await fn();
    } catch (e) {
      if (e instanceof UserError) {
        await ctx.reply(`⚠️ ${e.message}`);
      } else {
        s.log.error({ err: String(e), stack: (e as Error).stack }, "command failed");
        await ctx.reply("Something went wrong. Please try again in a moment.");
      }
    }
  }

  bot.command(["start", "help"], (ctx) =>
    run(ctx, async () => {
      const param = ctx.match?.trim();
      if (param && /^(c_|k_|link|refund|guide)/.test(param)) {
        await ctx.reply("Tap to continue:", {
          reply_markup: new InlineKeyboard().url("Open QIEPay", s.miniAppLink(param)),
        });
        return;
      }
      const [coin, ...tokens] = tokensFor(chainId).map((t) => t.symbol);
      await ctx.reply(`${HELP}\n\nPay in ${coin}, the native coin${tokens.length ? `, or in ${tokens.join(", ")}` : ""}.`, {
        parse_mode: "HTML",
        reply_markup: new InlineKeyboard()
          .url("Link my QIE ID", s.miniAppLink("link"))
          .row()
          .url("📖 Full guide: every feature explained", s.miniAppLink("guide")),
        link_preview_options: { is_disabled: true },
      });
    }),
  );

  bot.command("guide", (ctx) =>
    run(ctx, async () => {
      await ctx.reply(
        "Everything QIEPay can do: paying names and @handles, tips, splits, requests, escrow and claims, refunds, and how trust scores work.",
        { reply_markup: new InlineKeyboard().url("📖 Open the guide", s.miniAppLink("guide")) },
      );
    }),
  );

  bot.command("pay", (ctx) =>
    run(ctx, async () => {
      const parsed = parsePay(chainId, ctx.match ?? "");
      if (!parsed.ok) throw new UserError(`${parsed.error}\nUsage: ${USAGE.pay}`);
      const { target, token, amount, memo } = parsed.value;
      const recipient =
        target.kind === "handle"
          ? ({ kind: "user", username: target.username } as const)
          : target.kind === "name"
            ? ({ kind: "name", name: target.name } as const)
            : ({ kind: "address", address: target.address } as const);
      const card = await s.createPayment({ kind: "pay", chat: chatOf(ctx), creator: creatorOf(ctx), token, amount, memo, recipient });
      await postCard(ctx, card);
    }),
  );

  bot.command("tip", (ctx) =>
    run(ctx, async () => {
      const target = ctx.message?.reply_to_message?.from;
      if (!target) throw new UserError(`Reply to someone's message to tip them.\n${USAGE.tip}`);
      if (target.is_bot) throw new UserError("You can't tip a bot.");
      const parsed = parseTip(chainId, ctx.match ?? "");
      if (!parsed.ok) throw new UserError(`${parsed.error}\n${USAGE.tip}`);
      const card = await s.createPayment({
        kind: "tip",
        chat: chatOf(ctx),
        creator: creatorOf(ctx),
        ...parsed.value,
        recipient: { kind: "user", userId: target.id, username: target.username },
      });
      await postCard(ctx, card);
    }),
  );

  bot.command("split", (ctx) =>
    run(ctx, async () => {
      const parsed = parseSplit(chainId, ctx.match ?? "");
      if (!parsed.ok) throw new UserError(`${parsed.error}\nUsage: ${USAGE.split}`);
      const card = await s.createSplit({ chat: chatOf(ctx), creator: creatorOf(ctx), ...parsed.value });
      await postCard(ctx, card);
    }),
  );

  bot.command("request", (ctx) =>
    run(ctx, async () => {
      const parsed = parseRequest(chainId, ctx.match ?? "");
      if (!parsed.ok) throw new UserError(`${parsed.error}\nUsage: ${USAGE.request}`);
      const card = await s.createRequest({ chat: chatOf(ctx), creator: creatorOf(ctx), ...parsed.value });
      await postCard(ctx, card);
    }),
  );

  bot.command("link", (ctx) =>
    run(ctx, async () => {
      const link = await s.linkOf(ctx.from!.id);
      const intro = link
        ? `You're linked to <b>${esc(link.name)}</b>. Open QIEPay to link a different QIE ID.`
        : "Link your QIE ID so people can pay your @handle. You'll sign a message with the wallet that owns it (no gas, no funds moved).";
      await ctx.reply(intro, {
        parse_mode: "HTML",
        reply_markup: new InlineKeyboard().url(link ? "Change QIE ID" : "Link my QIE ID", s.miniAppLink("link")),
      });
    }),
  );

  bot.command("unlink", (ctx) =>
    run(ctx, async () => {
      await s.unlink(ctx.from!.id);
      await ctx.reply("Your Telegram account is no longer linked to a QIE ID.");
    }),
  );

  bot.command("me", (ctx) =>
    run(ctx, async () => {
      const link = await s.linkOf(ctx.from!.id);
      if (!link) {
        await ctx.reply("You haven't linked a QIE ID yet.", {
          reply_markup: new InlineKeyboard().url("Link my QIE ID", s.miniAppLink("link")),
        });
        return;
      }
      const t = await s.trustFor(link.address);
      const lines = [
        `👤 ${esc(displayName(creatorOf(ctx)))} → <b>${esc(link.name)}</b>`,
        `Wallet: <code>${link.address}</code>`,
        t.verified ? "✅ Verified QIE ID" : "Not verified yet. Verify with QIE ID to earn the badge and 20 trust points.",
        t.score === null ? "Trust score unavailable" : `Trust ${t.score.toFixed(0)}/100 (${esc(t.tier ?? "")})`,
      ];
      if (t.warning) lines.push(`⚠️ ${esc(t.warning)}`);
      await ctx.reply(lines.join("\n"), { parse_mode: "HTML" });
    }),
  );

  bot.command("stats", (ctx) =>
    run(ctx, async () => {
      const st = await s.stats();
      const vol = st.volume.length ? st.volume.map((v) => `${v.amount} ${v.token} (${v.count})`).join(", ") : "none yet";
      await ctx.reply(
        [
          "📊 <b>QIEPay so far</b>",
          `Linked QIE IDs: ${st.linkedUsers} (${st.linkedViaClaim} joined by claiming a payment)`,
          `Payments: ${st.payments} from ${st.uniquePayers} wallets`,
          `Volume: ${vol}`,
          `Active groups: ${st.activeGroups}`,
          `Escrow claims: ${st.claims}/${st.escrowDeposits}${st.claimRate === null ? "" : ` (${Math.round(st.claimRate * 100)}%)`}`,
          "",
          `All payments are on-chain: ${s.config.PUBLIC_URL.replace(/\/$/, "")}/stats`,
        ].join("\n"),
        { parse_mode: "HTML", link_preview_options: { is_disabled: true } },
      );
    }),
  );

  bot.callbackQuery(/^x:(.+)$/, async (ctx) => {
    try {
      await s.cancelCard(ctx.match[1]!, ctx.from.id);
      await s.refreshMessage(ctx.match[1]!);
      await ctx.answerCallbackQuery({ text: "Cancelled" });
    } catch (e) {
      await ctx.answerCallbackQuery({ text: e instanceof UserError ? e.message : "Couldn't cancel", show_alert: true });
    }
  });

  bot.catch((err) => {
    const e = err.error;
    if (e instanceof GrammyError) s.log.warn({ err: e.description }, "telegram error");
    else s.log.error({ err: String(e) }, "bot error");
  });

  return bot;
}

export const BOT_COMMANDS = [
  { command: "pay", description: "Pay a QIE ID or @handle: /pay yourname.qie 10 QIE" },
  { command: "tip", description: "Reply to a message: /tip 2" },
  { command: "split", description: "Split a bill: /split 1200 @a @b @c" },
  { command: "request", description: "Ask the group to pay you: /request 50 USDT" },
  { command: "link", description: "Link your QIE ID" },
  { command: "me", description: "Your QIE ID and trust score" },
  { command: "stats", description: "QIEPay usage" },
  { command: "guide", description: "Every feature explained" },
  { command: "help", description: "How QIEPay works" },
];

