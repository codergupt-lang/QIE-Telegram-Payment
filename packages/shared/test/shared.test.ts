import { describe, expect, it } from "vitest";
import { privateKeyToAccount } from "viem/accounts";
import { recoverTypedDataAddress } from "viem";
import {
  CLAIM_TYPES, claimDomain, formatAmount, normalizeQieName, parseAmount, parsePay, parseRequest, parseSplit,
  parseTip, recipientRefForUsername, splitShares,
} from "../src/index.js";
import { InitDataError, signInitDataForTesting, verifyInitData } from "../src/server.js";

const MAIN = 1990;

describe("parsePay", () => {
  it("parses a name payment with token and memo", () => {
    const r = parsePay(MAIN, "alex.qie 10 QIE dinner at 8");
    expect(r).toMatchObject({ ok: true, value: { target: { kind: "name", name: "alex.qie" }, memo: "dinner at 8" } });
    if (r.ok) expect(r.value.amount).toBe(10n * 10n ** 18n);
  });
  it("parses an @handle with a stablecoin, case-insensitive", () => {
    const r = parsePay(MAIN, "@Rahul_1 5.5 usdt");
    expect(r.ok && r.value.target).toEqual({ kind: "handle", username: "rahul_1" });
    expect(r.ok && r.value.token.symbol).toBe("USDT");
    expect(r.ok && r.value.amount).toBe(5_500_000n);
  });
  it("defaults to QIE and treats unknown words as memo", () => {
    const r = parsePay(MAIN, "Alex 3 pizza");
    expect(r.ok && r.value.target).toEqual({ kind: "name", name: "alex.qie" });
    expect(r.ok && r.value.token.symbol).toBe("QIE");
    expect(r.ok && r.value.memo).toBe("pizza");
  });
  it("rejects bad input", () => {
    expect(parsePay(MAIN, "").ok).toBe(false);
    expect(parsePay(MAIN, "alex.qie").ok).toBe(false);
    expect(parsePay(MAIN, "alex.qie -1").ok).toBe(false);
    expect(parsePay(MAIN, "alex.qie 0").ok).toBe(false);
    expect(parsePay(MAIN, "alex.qie 1.1234567 USDT").ok).toBe(false); // too many decimals
    expect(parsePay(MAIN, "@ab 1").ok).toBe(false); // handle too short
    expect(parsePay(MAIN, `alex.qie 1 QIE ${"x".repeat(141)}`).ok).toBe(false);
  });
});

describe("tip / request / split", () => {
  it("tip", () => {
    const r = parseTip(MAIN, "2");
    expect(r.ok && r.value.amount).toBe(2n * 10n ** 18n);
    expect(parseRequest(MAIN, "50 USDT tickets")).toMatchObject({ ok: true, value: { memo: "tickets" } });
  });
  it("split collects handles and memo and dedupes", () => {
    const r = parseSplit(MAIN, "1200 @aaaa @bbbb goa @cccc villa @AAAA");
    expect(r.ok && r.value.participants).toEqual(["aaaa", "bbbb", "cccc"]);
    expect(r.ok && r.value.memo).toBe("goa villa");
    expect(splitShares(1200n, 3)).toBe(300n);
    expect(parseSplit(MAIN, "1200 goa villa").ok).toBe(false);
  });
});

describe("helpers", () => {
  it("amounts", () => {
    expect(parseAmount("1,000.5", 6)).toBe(1_000_500_000n);
    expect(formatAmount(1_234_567_890n, 6)).toBe("1,234.56789");
    expect(formatAmount(10n ** 18n, 18)).toBe("1");
  });
  it("names and refs", () => {
    expect(normalizeQieName("ALEX.QIE")).toBe("alex.qie");
    expect(normalizeQieName("bad name")).toBeNull();
    expect(recipientRefForUsername("@Rahul")).toBe(recipientRefForUsername("rahul"));
  });
  it("claim typed data round-trips", async () => {
    const acct = privateKeyToAccount("0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d");
    const escrow = "0x5FbDB2315678afecb367f032d93F642f64180aa3";
    const message = { depositId: 1n, recipient: acct.address, deadline: 123n };
    const sig = await acct.signTypedData({ domain: claimDomain(31337, escrow), types: CLAIM_TYPES, primaryType: "Claim", message });
    const rec = await recoverTypedDataAddress({ domain: claimDomain(31337, escrow), types: CLAIM_TYPES, primaryType: "Claim", message, signature: sig });
    expect(rec).toBe(acct.address);
  });
});

describe("verifyInitData", () => {
  const token = "12345:TEST";
  const now = Date.UTC(2026, 10, 30);
  const fields = { auth_date: String(now / 1000 - 60), user: JSON.stringify({ id: 42, first_name: "R", username: "rahul" }), start_param: "c_abc" };
  it("accepts valid data", () => {
    const v = verifyInitData(signInitDataForTesting(fields, token), token, 3600, now);
    expect(v.user).toMatchObject({ id: 42, username: "rahul" });
    expect(v.startParam).toBe("c_abc");
  });
  it("rejects tampering, wrong token and expiry", () => {
    const signed = signInitDataForTesting(fields, token);
    const tampered = signed.replace("rahul", "alice");
    expect(() => verifyInitData(tampered, token, 3600, now)).toThrow(InitDataError);
    expect(() => verifyInitData(signed, "999:OTHER", 3600, now)).toThrow(InitDataError);
    expect(() => verifyInitData(signed, token, 30, now)).toThrow(/expired/);
  });
});
