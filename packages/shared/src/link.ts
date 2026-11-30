/**
 * The message a user signs to prove they own the wallet behind a QIE ID.
 * The server rebuilds it from its own stored challenge, so nothing here is trusted from the client.
 */
export function linkMessage(p: { telegramUserId: number | string; name: string; address: string; nonce: string; issuedAt: string }) {
  return [
    "QIEPay: link my Telegram account to my QIE ID.",
    "",
    `QIE ID: ${p.name}`,
    `Wallet: ${p.address}`,
    `Telegram user id: ${p.telegramUserId}`,
    `Nonce: ${p.nonce}`,
    `Issued at: ${p.issuedAt}`,
    "",
    "This signature does not move funds or cost gas.",
  ].join("\n");
}

const NAME = /^[a-z0-9][a-z0-9_-]{0,62}\.qie$/;

/** Normalise "Alex", "alex.qie" or "ALEX.QIE" to "alex.qie". Returns null if it is not a valid name. */
export function normalizeQieName(input: string): string | null {
  let s = input.trim().toLowerCase();
  if (!s.includes(".")) s = `${s}.qie`;
  return NAME.test(s) ? s : null;
}
