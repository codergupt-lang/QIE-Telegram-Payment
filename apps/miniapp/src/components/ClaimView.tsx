"use client";

import { useCallback, useEffect, useState } from "react";
import type { Hex } from "viem";
import { claimEscrowAbi } from "@qiepay/shared";
import { api, type Claim, type ClaimApproval, type Link } from "@/lib/api";
import { haptic, isSignedIn, tg } from "@/lib/telegram";
import { useAppConfig } from "./Providers";
import { LinkView } from "./LinkView";
import { WalletGate, useChainClients } from "./Wallet";
import { Button, Centered, ExternalLink, Notice, Panel, Spinner, errorText } from "./ui";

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
  if (!claims) return <Centered><Spinner /></Centered>;

  const claim = claims.find((c) => c.depositId === depositId);
  if (!claim) {
    return (
      <Centered>
        <Notice tone="info">This payment has already been claimed, or it was sent to someone else.</Notice>
      </Centered>
    );
  }

  return (
    <main className="page">
      <header className="hero">
        <p className="eyebrow">You've been paid</p>
        <h1>{claim.amountText}</h1>
        <p className="muted">
          from {claim.from}
          {claim.chat ? ` in ${claim.chat}` : ""}
          {claim.memo ? ` · ${claim.memo}` : ""}
        </p>
      </header>

      {claim.expired ? (
        <Notice tone="warn">
          The claim window has passed. You can still claim until the sender takes the money back.
        </Notice>
      ) : (
        <p className="muted center small">Claim before {new Date(claim.expiry).toLocaleDateString()}.</p>
      )}

      {link ? (
        <ClaimButton claim={claim} link={link} />
      ) : (
        <Panel title="Step 1: link a QIE ID">
          <p>Your QIE ID is your name on QIE. Payments to your @handle will go straight to it from now on.</p>
          <LinkView via="claim" onLinked={setLink} />
        </Panel>
      )}
    </main>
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
      <Panel>
        <Notice tone="success">
          Claimed to <strong>{link.name}</strong> ✓ It will show in your wallet in a few seconds.
        </Notice>
        {hash && cfg.explorer ? <ExternalLink href={`${cfg.explorer}/tx/${hash}`}>View transaction</ExternalLink> : null}
        {tg() ? <Button variant="secondary" onClick={() => tg()?.close()}>Back to chat</Button> : null}
      </Panel>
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
    <Panel title="Step 2: claim">
      <p>
        Sends <strong>{claim.amountText}</strong> to <strong>{link.name}</strong>. No gas needed: QIEPay submits it for you.
      </p>
      <Button busy={state === "working"} onClick={claimIt}>
        Claim {claim.amountText}
      </Button>
      {error ? <Notice tone="error">{error}</Notice> : null}
    </Panel>
  );
}

function SelfClaim({ approval, onDone }: { approval: ClaimApproval; onDone: (h: Hex) => void }) {
  const clients = useChainClients();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Panel>
      <p className="muted">Submit the claim from your wallet (needs a little QIE for gas).</p>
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
    </Panel>
  );
}
