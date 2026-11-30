"use client";

import { useEffect, useState } from "react";
import type { Address } from "viem";
import { useConfig } from "wagmi";
import { signMessage } from "wagmi/actions";
import { api, type Link } from "@/lib/api";
import { haptic, isSignedIn } from "@/lib/telegram";
import { WalletGate } from "./Wallet";
import { Button, ExternalLink, Notice, Panel, Spinner, errorText } from "./ui";

/** Where people get a QIE ID. Free IDs are issued through QIE Wallet. */
export const GET_QIE_ID_URL = "https://www.qie.digital/";

export function LinkView({ via = "command", onLinked }: { via?: "command" | "claim"; onLinked?: (link: Link) => void }) {
  const [current, setCurrent] = useState<Link | null | undefined>(undefined);

  useEffect(() => {
    if (!isSignedIn()) return setCurrent(null);
    api.get<{ link: Link | null }>("/api/me").then((r) => setCurrent(r.link), () => setCurrent(null));
  }, []);

  if (!isSignedIn()) {
    return <Notice tone="info">Open QIEPay from Telegram to link your QIE ID.</Notice>;
  }
  if (current === undefined) return <Spinner />;

  return (
    <>
      {current && via === "command" ? (
        <Notice tone="success">
          You're linked to <strong>{current.name}</strong>. Connect another wallet below to change it.
        </Notice>
      ) : null}
      <WalletGate purpose="prove you own your QIE ID">
        {(address) => (
          <NamePicker
            address={address}
            via={via}
            onLinked={(l) => {
              setCurrent(l);
              onLinked?.(l);
            }}
          />
        )}
      </WalletGate>
    </>
  );
}

function NamePicker({ address, via, onLinked }: { address: Address; via: "command" | "claim"; onLinked: (l: Link) => void }) {
  const wagmi = useConfig();
  const [names, setNames] = useState<{ domainName: string; domainType: string }[] | null>(null);
  const [manual, setManual] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Link | null>(null);

  useEffect(() => {
    setNames(null);
    api.get<{ names: { domainName: string; domainType: string }[] }>(`/api/names/${address}`).then(
      (r) => setNames(r.names),
      () => setNames([]),
    );
  }, [address]);

  async function link(name: string) {
    setBusy(name);
    setError(null);
    try {
      const ch = await api.post<{ nonce: string; message: string }>("/api/link/challenge", { name, address });
      const signature = await signMessage(wagmi, { message: ch.message, account: address });
      const result = await api.post<Link>("/api/link/verify", { nonce: ch.nonce, signature, via });
      setDone(result);
      haptic("success");
      onLinked(result);
    } catch (e) {
      setError(errorText(e));
      haptic("error");
    } finally {
      setBusy(null);
    }
  }

  if (done) {
    return <Notice tone="success">Linked to <strong>{done.name}</strong> ✓ People in your groups can now pay your @handle.</Notice>;
  }
  if (names === null) return <Spinner />;

  return (
    <Panel title={names.length ? "Choose your QIE ID" : "No QIE ID in this wallet"}>
      {names.map((n) => (
        <Button key={n.domainName} variant="secondary" busy={busy === n.domainName} onClick={() => link(n.domainName)}>
          {n.domainName}
        </Button>
      ))}
      {names.length === 0 ? (
        <>
          <p>
            Get a <strong>free QIE ID</strong> in the QIE Wallet app, then come back and connect that wallet.
          </p>
          <ExternalLink href={GET_QIE_ID_URL}>Get QIE Wallet and a free QIE ID →</ExternalLink>
        </>
      ) : null}
      <details className="manual">
        <summary>My QIE ID isn't listed</summary>
        <div className="manual-row">
          <input value={manual} onChange={(e) => setManual(e.target.value)} placeholder="yourname.qie" autoCapitalize="none" />
          <Button variant="secondary" busy={busy === manual} disabled={!manual} onClick={() => link(manual)}>
            Link
          </Button>
        </div>
      </details>
      <p className="muted small">You'll sign a message to prove this wallet owns the name. It's free and moves no funds.</p>
      {error ? <Notice tone="error">{error}</Notice> : null}
    </Panel>
  );
}
