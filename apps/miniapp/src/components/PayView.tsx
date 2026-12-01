"use client";

import { useCallback, useEffect, useState } from "react";
import { zeroAddress, type Hex } from "viem";
import { erc20Abi, formatAmount, payRouterAbi } from "@qiepay/shared";
import { api, type PayPlan, type PlannedCall } from "@/lib/api";
import { haptic, tg } from "@/lib/telegram";
import { useAppConfig } from "./Providers";
import { WalletGate, useChainClients } from "./Wallet";
import {
  Button, Card, Centered, ExternalLink, Icon, Loading, Notice, Person, Steps, Success, TrustPanel,
  errorText, type IconName,
} from "./ui";
import { Shell } from "./Site";

type Step = "idle" | "approve" | "pay" | "confirm" | "done";

const KIND: Record<PayPlan["kind"], { label: string; icon: IconName }> = {
  pay: { label: "Payment", icon: "send" },
  tip: { label: "Tip", icon: "gift" },
  split: { label: "Split", icon: "receipt" },
  request: { label: "Request", icon: "hand" },
};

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
  if (!plan) return <Loading label="Loading payment…" />;

  const fmt = (units: string) => formatAmount(BigInt(units), plan.token.decimals);
  const selected = plan.shares?.find((s) => s.username === share);
  const call: PlannedCall | null = plan.kind === "split" ? (selected?.call ?? null) : plan.call;
  const amount = plan.kind === "split" ? (selected?.amount ?? plan.shares?.[0]?.amount ?? "0") : plan.amount;
  const kind = KIND[plan.kind];
  const toCreator = plan.kind === "request" || plan.kind === "split";

  return (
    <Shell width="split">
      <div className="app-cols">
      <div className="app-col">
      <Card className="hero">
        <p className="eyebrow">
          <Icon name={kind.icon} size={15} /> {kind.label}
          {plan.kind === "split" ? " · your share" : ""}
        </p>
        <div className="amount">
          <span className="amount-value">{fmt(amount)}</span>
          <span className="amount-symbol">{plan.token.symbol}</span>
        </div>
        <p className="hero-sub">
          {plan.memo ? <>“{plan.memo}” · </> : null}
          {toCreator ? `requested by ${plan.creator}` : `from ${plan.creator}`}
        </p>
      </Card>

      <Card title="Paying">
        <Person
          label={plan.recipient.label}
          address={plan.route === "direct" ? plan.recipient.address : null}
          sub={plan.route === "escrow" ? "No QIE ID linked yet" : undefined}
        />
        {plan.route === "direct" ? <TrustPanel trust={plan.trust} /> : null}
        {plan.trust?.warning && plan.route === "direct" ? (
          <Notice tone="warn">
            <strong>{plan.trust.warning}.</strong> Only pay people you know.
          </Notice>
        ) : null}
        {plan.ownerChanged ? (
          <Notice tone="warn">
            {plan.recipient.name} moved to a different wallet after this card was posted. You'll pay its current owner.
          </Notice>
        ) : null}
        {plan.route === "escrow" ? (
          <Notice tone="info">
            Your payment is held safely in escrow until {plan.recipient.label} claims it with a QIE ID. If it isn't claimed
            within {plan.claimWindowDays} days, you can take it back.
          </Notice>
        ) : null}
      </Card>

      {plan.shares ? (
        <Card title={`Shares · ${plan.shares.filter((s) => s.paid).length} of ${plan.shares.length} paid`}>
          <div className="list">
            {plan.shares.map((s) => (
              <label key={s.username} className="list-item" style={{ cursor: s.paid ? "default" : "pointer" }}>
                {s.paid ? (
                  <span style={{ color: "var(--ok)", display: "inline-flex" }}><Icon name="check" /></span>
                ) : (
                  <input
                    className="share-pick"
                    type="radio"
                    name="share"
                    checked={share === s.username}
                    onChange={() => setShare(s.username)}
                  />
                )}
                <span className="list-main">
                  <span className="list-title">@{s.username}</span>
                  {s.mine ? <span className="list-sub"> · you</span> : null}
                </span>
                <span className={s.paid ? "muted small" : "list-title"}>
                  {s.paid ? "Paid" : `${fmt(s.amount)} ${plan.token.symbol}`}
                </span>
              </label>
            ))}
          </div>
        </Card>
      ) : null}

      </div>
      <div className="app-col sticky">
      {call ? (
        <WalletGate purpose="pay">
          {() => <PayButton plan={plan} call={call} amountText={`${fmt(amount)} ${plan.token.symbol}`} onDone={load} />}
        </WalletGate>
      ) : (
        <Status plan={plan} explorer={cfg.explorer} />
      )}
      </div>
      </div>
    </Shell>
  );
}

function Status({ plan, explorer }: { plan: PayPlan; explorer: string | null }) {
  const done = plan.status === "paid" || plan.status === "claimed" || plan.status === "escrowed" || (plan.kind === "split" && plan.status === "open");
  const text: Record<PayPlan["status"], [string, string]> = {
    open: ["All shares are paid", "Everyone has paid their share."],
    paid: ["Paid", "This payment is complete."],
    escrowed: ["In escrow", "Paid into escrow. Waiting for the recipient to claim it."],
    claimed: ["Claimed", "The recipient has claimed this payment."],
    refunded: ["Refunded", "This payment was returned to the sender."],
    cancelled: ["Cancelled", "This card was cancelled by its creator."],
  };
  const [title, body] = text[plan.status];
  return (
    <Card>
      {done ? (
        <Success title={title}>
          <p>{body}</p>
        </Success>
      ) : (
        <Notice tone="info">{body}</Notice>
      )}
      {plan.paidTx && explorer ? (
        <p className="center">
          <ExternalLink href={`${explorer}/tx/${plan.paidTx}`}>View on QIE explorer</ExternalLink>
        </p>
      ) : null}
      {tg() ? <Button variant="secondary" onClick={() => tg()?.close()}>Back to chat</Button> : null}
    </Card>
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
  const isToken = plan.token.address !== zeroAddress;
  const stepNames = isToken ? ["Approve", "Sign", "Confirm"] : ["Sign", "Confirm"];
  const stepIndex = { idle: 0, approve: 0, pay: isToken ? 1 : 0, confirm: isToken ? 2 : 1, done: stepNames.length }[step];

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
      if (balance < amount) throw new Error(`This wallet doesn't have enough ${plan.token.symbol}.`);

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
      setTimeout(() => void onDone(), 3000);
    } catch (e) {
      setStep("idle");
      setError(errorText(e));
      haptic("error");
    }
  }

  if (step === "done") {
    return (
      <Card>
        <Success title="Payment sent">
          <p>{amountText} is on its way. The card in your chat will update in a few seconds.</p>
        </Success>
        {hash && cfg.explorer ? (
          <p className="center">
            <ExternalLink href={`${cfg.explorer}/tx/${hash}`}>View on QIE explorer</ExternalLink>
          </p>
        ) : null}
        {tg() ? <Button variant="secondary" onClick={() => tg()?.close()}>Back to chat</Button> : null}
      </Card>
    );
  }

  const busy = step !== "idle";
  const label: Record<Step, string> = {
    idle: `Pay ${amountText}`,
    approve: `Approve ${plan.token.symbol} in your wallet…`,
    pay: "Confirm in your wallet…",
    confirm: "Confirming on QIE…",
    done: "",
  };

  return (
    <Card>
      {needsAck ? (
        <label className="ack">
          <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />
          <span>I know this person and want to pay anyway.</span>
        </label>
      ) : null}
      <Button busy={busy} disabled={needsAck && !ack} onClick={pay}>
        {label[step]}
      </Button>
      {busy ? <Steps steps={stepNames} current={stepIndex} /> : null}
      {isToken && !busy ? (
        <p className="muted small center">First time paying with {plan.token.symbol}? Your wallet asks you to approve it, then to pay.</p>
      ) : null}
      {hash && cfg.explorer ? (
        <p className="center small">
          <ExternalLink href={`${cfg.explorer}/tx/${hash}`}>View transaction</ExternalLink>
        </p>
      ) : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
    </Card>
  );
}
