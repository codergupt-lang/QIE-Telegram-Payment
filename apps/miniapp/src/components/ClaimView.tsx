"use client";

import { useCallback, useEffect, useState } from "react";
import type { Hex } from "viem";
import { claimEscrowAbi } from "@qiepay/shared";
import { api, type Claim, type ClaimApproval, type Link } from "@/lib/api";
import { haptic, isSignedIn, tg } from "@/lib/telegram";
import { useAppConfig } from "./Providers";
import { GetQieId, LinkView } from "./LinkView";
import { WalletGate, useChainClients } from "./Wallet";
import {
  Button, Card, Centered, ExternalLink, Icon, Loading, Notice, QieIdLogo, Steps, Success, errorText,
} from "./ui";
import { Shell } from "./Site";

export function ClaimView({ depositId }: { depositId: string }) {
  const [claims, setClaims] = useState<Claim[] | null>(null);
  const [link, setLink] = useState<Link | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api.get<{ claims: Claim[]; link: Link | null }>("/api/claims").then(
      (r) => {
        setClaims(r.claims);
        setLink(r.link);
      },
      (e) => setError(errorText(e)),
    );
  }, []);
  useEffect(load, [load]);

  if (!isSignedIn()) return <Centered><Notice tone="info">Open this from Telegram to claim your payment.</Notice></Centered>;
  if (error) return <Centered><Notice tone="error">{error}</Notice></Centered>;
  if (!claims) return <Loading label="Finding your payment…" />;

  const claim = claims.find((c) => c.depositId === depositId);
  if (!claim) {
    return (
      <Centered>
        <Notice tone="info">This payment has already been claimed, or it was sent to someone else.</Notice>
      </Centered>
    );
  }

  return (
    <Shell width="split">
      <div className="app-cols">
      <div className="app-col">
      <Card className="hero">
        <p className="eyebrow"><Icon name="gift" size={15} /> You've been paid</p>
        <div className="amount">
          <span className="amount-value">{claim.amountText.split(" ")[0]}</span>
          <span className="amount-symbol">{claim.token.symbol}</span>
        </div>
        <p className="hero-sub">
          from {claim.from}
          {claim.chat ? ` in ${claim.chat}` : ""}
          {claim.memo ? <> · “{claim.memo}”</> : null}
        </p>
        <p className="muted small" style={{ marginTop: 6 }}>
          {claim.expired
            ? "The claim window has passed, but you can still claim until the sender takes it back."
            : `Claim by ${new Date(claim.expiry).toLocaleDateString(undefined, { day: "numeric", month: "short" })}`}
        </p>
      </Card>

      <Steps steps={["Link your QIE ID", "Claim"]} current={link ? 1 : 0} />
      </div>
      <div className="app-col sticky">

      {link ? (
        <ClaimButton claim={claim} link={link} />
      ) : (
        <>
          <Card>
            <div className="person">
              <span style={{ flex: "none" }}><QieIdLogo size={44} /></span>
              <div>
                <div className="list-title">Your QIE ID is your name on QIE</div>
                <div className="list-sub">Link it once. Payments to your @handle go straight to it from then on.</div>
              </div>
            </div>
            <GetQieId />
            <p className="muted small center">Already have one? Connect the wallet that holds it below.</p>
          </Card>
          <LinkView via="claim" onLinked={setLink} />
        </>
      )}
      </div>
      </div>
    </Shell>
  );
}

function ClaimButton({ claim, link }: { claim: Claim; link: Link }) {
  const cfg = useAppConfig();
  const [state, setState] = useState<"idle" | "working" | "needs-wallet" | "done">("idle");
  const [approval, setApproval] = useState<ClaimApproval | null>(null);
  const [hash, setHash] = useState<Hex | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function claimIt() {
    setState("working");
    setError(null);
    try {
      const a = await api.post<ClaimApproval>(`/api/claims/${claim.depositId}/approve`, { relay: true });
      setApproval(a);
      if (a.txHash) {
        setHash(a.txHash);
        void api.post("/api/tx", { hash: a.txHash }).catch(() => {});
        setState("done");
        haptic("success");
      } else {
        // The bot couldn't pay the gas; submit the approved claim from the user's wallet instead.
        setState("needs-wallet");
      }
    } catch (e) {
      setError(errorText(e));
      setState("idle");
    }
  }

  if (state === "done") {
    return (
      <Card>
        <Success title="Claimed">
          <p>
            {claim.amountText} is on its way to <strong>{link.name}</strong>.
          </p>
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

  if (state === "needs-wallet" && approval) {
    return (
      <WalletGate purpose="submit your claim">
        {() => <SelfClaim approval={approval} onDone={(h) => { setHash(h); setState("done"); }} />}
      </WalletGate>
    );
  }

  return (
    <Card>
      <div className="row">
        <span className="row-label">Send to</span>
        <span className="row-value" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <QieIdLogo /> {link.name}
        </span>
      </div>
      <div className="row">
        <span className="row-label">Network fee</span>
        <span className="row-value" style={{ color: "var(--ok)" }}>Free, paid by QIEPay</span>
      </div>
      <Button busy={state === "working"} onClick={claimIt}>
        Claim {claim.amountText}
      </Button>
      {error ? <Notice tone="error">{error}</Notice> : null}
    </Card>
  );
}

function SelfClaim({ approval, onDone }: { approval: ClaimApproval; onDone: (h: Hex) => void }) {
  const clients = useChainClients();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Card>
      <Notice tone="info">QIEPay couldn't cover the network fee right now. Submit the claim from your wallet instead (needs a little QIE).</Notice>
      <Button
        busy={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            const { wallet, pub, account } = await clients();
            const h = await wallet.writeContract({
              address: approval.escrow, abi: claimEscrowAbi, functionName: "claim", chain: wallet.chain, account,
              args: [BigInt(approval.depositId), approval.recipient, BigInt(approval.deadline), approval.signature],
            });
            void api.post("/api/tx", { hash: h }).catch(() => {});
            await pub.waitForTransactionReceipt({ hash: h });
            onDone(h);
          } catch (e) {
            setError(errorText(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        Submit claim
      </Button>
      {error ? <Notice tone="error">{error}</Notice> : null}
    </Card>
  );
}
