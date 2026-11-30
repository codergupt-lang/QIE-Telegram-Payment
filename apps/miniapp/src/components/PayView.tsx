"use client";

import { useCallback, useEffect, useState } from "react";
import { zeroAddress, type Hex } from "viem";
import { erc20Abi, formatAmount, payRouterAbi } from "@qiepay/shared";
import { api, type PayPlan, type PlannedCall } from "@/lib/api";
import { haptic, tg } from "@/lib/telegram";
import { useAppConfig } from "./Providers";
import { WalletGate, useChainClients } from "./Wallet";
import { Button, Centered, ExternalLink, Notice, Panel, Row, Spinner, TrustBadge, errorText, short } from "./ui";

type Step = "idle" | "approve" | "pay" | "confirm" | "done";

const TITLES: Record<PayPlan["kind"], string> = { pay: "Payment", tip: "Tip", split: "Split", request: "Request" };

export function PayView({ cardId }: { cardId: string }) {
  const cfg = useAppConfig();
  const [plan, setPlan] = useState<PayPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [share, setShare] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const p = await api.get<PayPlan>(`/api/cards/${encodeURIComponent(cardId)}`);
      setPlan(p);
      setShare((cur) => cur ?? p.shares?.find((s) => s.mine && !s.paid)?.username ?? p.shares?.find((s) => !s.paid)?.username ?? null);
    } catch (e) {
      setError(errorText(e));
    }
  }, [cardId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (error) return <Centered><Notice tone="error">{error}</Notice></Centered>;
  if (!plan) return <Centered><Spinner /></Centered>;

  const fmt = (units: string) => `${formatAmount(BigInt(units), plan.token.decimals)} ${plan.token.symbol}`;
  const selected = plan.shares?.find((s) => s.username === share);
  const call: PlannedCall | null = plan.kind === "split" ? (selected?.call ?? null) : plan.call;
  const amount = plan.kind === "split" ? (selected?.amount ?? "0") : plan.amount;

  return (
    <main className="page">
      <header className="hero">
        <p className="eyebrow">{TITLES[plan.kind]}{plan.memo ? ` · ${plan.memo}` : ""}</p>
        <h1>{fmt(amount)}</h1>
        <p className="muted">
          {plan.kind === "request" || plan.kind === "split" ? `to ${plan.creator}` : `from ${plan.creator}`}
        </p>
      </header>

      <Panel title="Recipient">
        <Row label="To">
          <strong>{plan.recipient.label}</strong>
        </Row>
        {plan.recipient.address && plan.route === "direct" ? (
          <Row label="Wallet">
            <code>{short(plan.recipient.address)}</code>
          </Row>
        ) : null}
        {plan.route === "direct" ? <TrustBadge trust={plan.trust} /> : null}
        {plan.trust?.warning && plan.route === "direct" ? (
          <Notice tone="warn">
            <strong>{plan.trust.warning}.</strong> Make sure you know who you're paying before you sign.
          </Notice>
        ) : null}
        {plan.ownerChanged ? (
          <Notice tone="warn">
            {plan.recipient.name} has moved to a different wallet since this card was posted. You'll pay its current owner.
          </Notice>
        ) : null}
        {plan.route === "escrow" ? (
          <Notice tone="info">
            {plan.recipient.label} hasn't linked a QIE ID yet. Your payment is held in escrow until they claim it with a
            free QIE ID. If it isn't claimed within {plan.claimWindowDays} days, you can take it back.
          </Notice>
        ) : null}
      </Panel>

      {plan.shares ? (
        <Panel title="Shares">
          {plan.shares.map((s) => (
            <label key={s.username} className={`share ${s.paid ? "share-paid" : ""}`}>
              <input
                type="radio"
                name="share"
                disabled={s.paid}
                checked={share === s.username}
                onChange={() => setShare(s.username)}
              />
              <span>@{s.username}{s.mine ? " (you)" : ""}</span>
              <span className="share-amount">{s.paid ? "Paid ✓" : fmt(s.amount)}</span>
            </label>
          ))}
        </Panel>
      ) : null}

      {call ? (
        <WalletGate purpose="pay">
          {() => <PayButton plan={plan} call={call} amountText={fmt(amount)} onDone={load} />}
        </WalletGate>
      ) : (
        <Status plan={plan} explorer={cfg.explorer} />
      )}
    </main>
  );
}

function Status({ plan, explorer }: { plan: PayPlan; explorer: string | null }) {
  const text: Record<PayPlan["status"], string> = {
    open: plan.kind === "split" ? "Everyone has paid their share." : "Nothing to pay.",
    paid: "This has been paid. ✓",
    escrowed: "Paid into escrow. Waiting for the recipient to claim it.",
    claimed: "The recipient has claimed this payment. ✓",
    refunded: "This payment was refunded to the sender.",
    cancelled: "This card was cancelled.",
  };
  return (
    <Panel>
      <Notice tone={plan.status === "cancelled" || plan.status === "refunded" ? "info" : "success"}>{text[plan.status]}</Notice>
      {plan.paidTx && explorer ? <ExternalLink href={`${explorer}/tx/${plan.paidTx}`}>View transaction</ExternalLink> : null}
      {tg() ? <Button variant="secondary" onClick={() => tg()?.close()}>Back to chat</Button> : null}
    </Panel>
  );
}

function PayButton({ plan, call, amountText, onDone }: { plan: PayPlan; call: PlannedCall; amountText: string; onDone: () => Promise<void> }) {
  const cfg = useAppConfig();
  const clients = useChainClients();
  const [step, setStep] = useState<Step>("idle");
  const [error, setError] = useState<string | null>(null);
  const [hash, setHash] = useState<Hex | null>(null);
  const [ack, setAck] = useState(false);
  const needsAck = plan.route === "direct" && !!plan.trust?.warning;

  async function pay() {
    setError(null);
    try {
      const { wallet, pub, account } = await clients();
      const amount = BigInt(call.payment.amount);
      const token = call.payment.token;
      const native = token === zeroAddress;

      const balance = native
        ? await pub.getBalance({ address: account })
        : await pub.readContract({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [account] });
      if (balance < amount) throw new Error(`Not enough ${plan.token.symbol} in this wallet.`);

      if (!native) {
        const allowance = await pub.readContract({
          address: token, abi: erc20Abi, functionName: "allowance", args: [account, plan.router],
        });
        if (allowance < amount) {
          setStep("approve");
          const h = await wallet.writeContract({
            address: token, abi: erc20Abi, functionName: "approve", args: [plan.router, amount], chain: wallet.chain, account,
          });
          await pub.waitForTransactionReceipt({ hash: h });
        }
      }

      setStep("pay");
      const value = native ? amount : 0n;
      const tx =
        call.fn === "pay"
          ? await wallet.writeContract({
              address: plan.router, abi: payRouterAbi, functionName: "pay", value, chain: wallet.chain, account,
              args: [{ ...call.payment, amount }],
            })
          : await wallet.writeContract({
              address: plan.router, abi: payRouterAbi, functionName: "payToHandle", value, chain: wallet.chain, account,
              args: [{ ...call.payment, amount }],
            });
      setHash(tx);
      void api.post("/api/tx", { hash: tx }).catch(() => {});
      setStep("confirm");
      const receipt = await pub.waitForTransactionReceipt({ hash: tx });
      if (receipt.status !== "success") throw new Error("The transaction failed on-chain.");
      setStep("done");
      haptic("success");
      setTimeout(() => void onDone(), 2500);
    } catch (e) {
      setStep("idle");
      setError(errorText(e));
      haptic("error");
    }
  }

  const label: Record<Step, string> = {
    idle: `Pay ${amountText}`,
    approve: `Approve ${plan.token.symbol} in your wallet…`,
    pay: "Confirm in your wallet…",
    confirm: "Waiting for QIE…",
    done: "Paid ✓",
  };

  return (
    <Panel>
      {needsAck ? (
        <label className="ack">
          <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />
          <span>I know this person and want to pay anyway.</span>
        </label>
      ) : null}
      <Button busy={step !== "idle" && step !== "done"} disabled={step === "done" || (needsAck && !ack)} onClick={pay}>
        {label[step]}
      </Button>
      {plan.token.address !== zeroAddress && step === "idle" ? (
        <p className="muted small">Tokens need two signatures the first time: an approval, then the payment.</p>
      ) : null}
      {hash && cfg.explorer ? <ExternalLink href={`${cfg.explorer}/tx/${hash}`}>View transaction</ExternalLink> : null}
      {step === "done" ? (
        <Notice tone="success">
          Payment sent. The card in the chat will update in a few seconds.
          {tg() ? <Button variant="secondary" onClick={() => tg()?.close()}>Back to chat</Button> : null}
        </Notice>
      ) : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
    </Panel>
  );
}
