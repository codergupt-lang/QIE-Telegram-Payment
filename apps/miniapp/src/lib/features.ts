import type { IconName } from "@/components/ui";

/** Every QIEPay feature, explained once and shared by the home screen and the guide. */
export interface Feature {
  id: string;
  icon: IconName;
  title: string;
  /** One line: what it does. */
  summary: string;
  /** Example command, if the feature has one. */
  command?: string;
  /** How to use it, step by step. */
  steps: string[];
  /** Good to know. */
  notes: string[];
}

export interface FeatureContext {
  claimWindowDays: number;
  lowTrustScore: number;
  botUsername: string;
}

export function features(c: FeatureContext): Feature[] {
  return [
    {
      id: "pay-name",
      icon: "send",
      title: "Pay a QIE ID",
      summary: "Send QIE or stablecoins to anyone's QIE ID without leaving the chat.",
      command: "/pay yourname.qie 10 QIE dinner",
      steps: [
        "Type the command in any group with the bot: who to pay, the amount, the currency and an optional note.",
        "The bot posts a payment card showing the recipient's Verified status and QIE trust score.",
        "Tap Pay. QIEPay looks the name up again, so you always pay the wallet that owns it right now.",
        "Connect your wallet and confirm. The card in the chat turns “✅ Paid” within seconds.",
      ],
      notes: [
        "The .qie ending is optional: /pay yourname 10 works too. You can also pay a 0x wallet address.",
        "The currency defaults to QIE if you leave it out. Notes can be up to 140 characters.",
        "Only the person who posted a card can cancel it, and only before it's paid.",
      ],
    },
    {
      id: "pay-handle",
      icon: "link",
      title: "Pay an @handle",
      summary: "Pay someone by their Telegram @handle, even if they don't have a QIE ID yet.",
      command: "/pay @friend 5 USDT",
      steps: [
        "If they've linked a QIE ID, the payment goes straight to it, like any other payment.",
        "If they haven't, your payment waits safely in escrow and the bot tells them they've been paid.",
        "They tap Claim, get a free QIE ID (or link the one they have), and claim. QIEPay pays their network fee.",
        `If they don't claim within ${c.claimWindowDays} days, you can take your money back.`,
      ],
      notes: [
        "If QIEPay has seen them in a group before, the payment is tied to their Telegram account, not only to the handle.",
        "Each escrowed payment has a size limit per currency. See Currencies below.",
      ],
    },
    {
      id: "tip",
      icon: "gift",
      title: "Tip a message",
      summary: "Reward a helpful answer, a winning quiz reply or a great post with one command.",
      command: "/tip 2",
      steps: [
        "Reply to someone's message with /tip and an amount, for example /tip 2 or /tip 2 USDT thanks!",
        "The bot posts a tip card for that message's author. Tap Pay and confirm.",
      ],
      notes: [
        "The tip goes to the author's linked QIE ID. If they haven't linked one, it waits in escrow until they claim it.",
        "Handy for community managers, creators, quizzes and AMAs.",
      ],
    },
    {
      id: "split",
      icon: "receipt",
      title: "Split a bill",
      summary: "Share a cost equally and watch everyone pay their part in real time.",
      command: "/split 1200 QIE @a @b @c goa villa",
      steps: [
        "The organiser lists the total, the currency and everyone who owes a share.",
        "The total is divided equally between the people listed and the organiser. In this example, 4 people pay 300 QIE each.",
        "Each person taps “Pay my share”. Your own share is picked for you.",
        "The card ticks people off as they pay and shows “Everyone has paid” at the end. All shares go to the organiser's QIE ID.",
      ],
      notes: [
        "The organiser needs a linked QIE ID first (/link), so people know where the money goes.",
        "Up to 20 people per split. Any rounding remainder stays with the organiser.",
      ],
    },
    {
      id: "request",
      icon: "hand",
      title: "Request money",
      summary: "Post a card anyone in the group can pay you from.",
      command: "/request 50 USDT tickets",
      steps: [
        "Type the amount, the currency and what it's for.",
        "Anyone in the group can tap Pay. The card shows who paid and turns “✅ Paid”.",
      ],
      notes: ["You need a linked QIE ID first (/link), so the money has somewhere to go."],
    },
    {
      id: "link",
      icon: "shieldCheck",
      title: "Link your QIE ID",
      summary: "Prove you own a QIE ID so people can pay your @handle and see your trust score.",
      command: "/link",
      steps: [
        "Connect the wallet that holds your QIE ID. QIEPay lists the IDs it owns.",
        "Pick one and sign a short message. Signing is free and moves no money.",
        "From then on, payments to your @handle go straight to that QIE ID.",
      ],
      notes: [
        "Nobody can link your name without your wallet's signature, so nobody can pretend to be you in a group.",
        "One Telegram account links to one QIE ID. Use /link again to switch, or /unlink to remove it.",
        "No QIE ID yet? Tap “Get your QIE ID”. Free IDs are available.",
      ],
    },
    {
      id: "claim",
      icon: "gift",
      title: "Claim a payment",
      summary: "Collect money sent to your @handle before you had a QIE ID, with no network fee.",
      steps: [
        "Tap the Claim button the bot sends you, in the group or in a private chat.",
        "Link a QIE ID, or get a free one first.",
        "Tap Claim. QIEPay submits the transaction and pays the network fee for you.",
      ],
      notes: [
        "Only you can claim: QIEPay checks your Telegram account and sends the money only to the QIE ID you linked.",
        `Claim within ${c.claimWindowDays} days. After that, the sender can take it back.`,
      ],
    },
    {
      id: "refund",
      icon: "undo",
      title: "Take back unclaimed money",
      summary: `Get escrowed money back if nobody claimed it within ${c.claimWindowDays} days.`,
      steps: [
        "Open QIEPay and tap “Take back unclaimed payments”.",
        "Connect the wallet you paid from. Your escrowed payments are listed with their status.",
        "Tap “Take back” on any payment that wasn't claimed in time.",
      ],
      notes: [
        "Only the original sender can take a payment back, and nobody can stop it, not even QIEPay.",
      ],
    },
    {
      id: "trust-check",
      icon: "shield",
      title: "Trust check before you pay",
      summary: "Every card shows who you're paying, whether they're verified and how trusted they are.",
      steps: [
        "Cards and the payment screen show the recipient's Verified QIE ID badge and their QIE trust score (0–100).",
        `If the score is below ${c.lowTrustScore} or the community has flagged the wallet, you see a warning.`,
        "With a warning, you have to confirm “I know this person” before you can pay.",
      ],
      notes: ["See “How trust scores work” below for what goes into the score."],
    },
    {
      id: "me",
      icon: "info",
      title: "Your profile",
      summary: "See your linked QIE ID, your trust score and how to raise it.",
      command: "/me",
      steps: ["Send /me to the bot, or open QIEPay to see your QIE ID with a full score breakdown."],
      notes: [],
    },
    {
      id: "stats",
      icon: "chart",
      title: "Public stats",
      summary: "Live usage numbers that anyone can check against the blockchain.",
      command: "/stats",
      steps: [
        "Send /stats, or open the Stats page: linked QIE IDs, payments, volume, active groups and claim rate.",
        "Every payment number comes from QIEPay's verified contracts, so anyone can check it on the QIE explorer.",
      ],
      notes: [],
    },
  ];
}

export const COMMANDS: { cmd: string; what: string }[] = [
  { cmd: "/pay yourname.qie 10 QIE note", what: "Pay a QIE ID, an @handle or a wallet address" },
  { cmd: "/tip 2", what: "Reply to a message to tip its author" },
  { cmd: "/split 1200 QIE @a @b note", what: "Split a bill equally" },
  { cmd: "/request 50 USDT note", what: "Ask the group to pay you" },
  { cmd: "/link", what: "Link your QIE ID" },
  { cmd: "/unlink", what: "Remove your linked QIE ID" },
  { cmd: "/me", what: "Your QIE ID and trust score" },
  { cmd: "/stats", what: "Public usage numbers" },
  { cmd: "/guide", what: "This guide" },
  { cmd: "/help", what: "Quick help" },
];

/** QIE reputation tiers (from QIE's reputation service). */
export const TIERS = [
  { name: "New", range: "0–29" },
  { name: "Active", range: "30–49" },
  { name: "Trusted", range: "50–69" },
  { name: "Strong", range: "70–84" },
  { name: "Elite", range: "85–100" },
];

/** What makes up the QIE trust score. Points match QIE's reputation model 2.0. */
export const FACTORS: { key: string; label: string; points: number; how: string }[] = [
  { key: "kyc", label: "Verified QIE ID", points: 20, how: "Complete identity verification with QIE ID." },
  { key: "id", label: "QIE ID tier", points: 15, how: "Upgraded ID 3 points, Regular 9, Premium 15." },
  { key: "tx", label: "On-chain activity", points: 15, how: "Keep transacting on QIE." },
  { key: "holdings", label: "QIE holdings", points: 15, how: "How much QIE, the native coin, you hold." },
  { key: "age", label: "Wallet age", points: 10, how: "Time since your first transaction on QIE." },
  { key: "swaps", label: "Swap activity", points: 10, how: "Swaps made through QIE's swap." },
  { key: "lock", label: "Loyalty lock", points: 5, how: "Lock QIE in Loyalty Lock." },
  { key: "staking", label: "Active staking", points: 5, how: "Stake QIE." },
];

export interface Faq {
  q: string;
  a: string;
}

export function faqs(c: FeatureContext): Faq[] {
  return [
    {
      q: "Does QIEPay hold my money?",
      a: "No. Payments go straight from your wallet to the recipient in one transaction. The only exception is a payment to someone without a QIE ID: that waits in an escrow contract which only they can claim and only you can take back.",
    },
    {
      q: "Is there a fee?",
      a: "QIEPay charges nothing. You pay QIE's network fee, which is a tiny amount of QIE. When someone claims an escrowed payment, QIEPay pays their network fee.",
    },
    {
      q: "Can I undo a payment?",
      a: `Payments on QIE are final, so check the recipient and the trust check before you confirm. Escrowed payments that nobody claims can be taken back after ${c.claimWindowDays} days.`,
    },
    {
      q: "Why do I see a warning?",
      a: `The recipient's QIE trust score is below ${c.lowTrustScore}, or other wallets have flagged transactions with them. It doesn't mean they're a scammer, only that there's little history to go on. Pay people you know.`,
    },
    {
      q: "Will QIEPay ever ask for my seed phrase or private key?",
      a: "Never. You approve everything in your own wallet. Anyone asking for your seed phrase is not QIEPay.",
    },
    {
      q: "Who can see my payments?",
      a: "Payments are recorded on QIE Mainnet, which is public. Your card shows in the group where you posted it. QIEPay stores which Telegram account is linked to which QIE ID, so it can route @handle payments.",
    },
    {
      q: "Which wallets work?",
      a: "Any wallet that supports QIE Mainnet, such as QIE Wallet or MetaMask. QIEPay switches your wallet to QIE Mainnet, or adds it, when you pay.",
    },
    {
      q: `How do I add @${c.botUsername} to my group?`,
      a: `Open @${c.botUsername} in Telegram, tap its name, then “Add to Group”. Group admins can use it for tip jars, quiz rewards and splitting costs.`,
    },
  ];
}
