"use client";

import { useEffect, useState } from "react";
import type { Address } from "viem";
import { useConfig } from "wagmi";
import { signMessage } from "wagmi/actions";
import { api, type Link } from "@/lib/api";
import { haptic, isSignedIn, openExternal } from "@/lib/telegram";
import { useAppConfig } from "./Providers";
import { WalletGate } from "./Wallet";
import { Button, Card, Icon, Notice, QieIdLogo, Spinner, Success, errorText } from "./ui";

/** "Get your QIE ID" entry point. The label is fixed by QIE's partner brand rules. */
export function GetQieId({ variant = "secondary" }: { variant?: "primary" | "secondary" }) {
  const cfg = useAppConfig();
  return (
    <Button variant={variant} onClick={() => openExternal(cfg.getQieIdUrl)}>
      Get your QIE ID
    </Button>
  );
}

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
          You're linked to <strong>{current.name}</strong>. Connect a different wallet to change it.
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
    return (
      <Card>
        <Success title={`Linked to ${done.name}`}>
          <p>People in your groups can now pay your @handle, and your cards show your trust score.</p>
        </Success>
      </Card>
    );
  }

  return (
    <Card title={names === null ? "Looking up your QIE IDs" : names.length ? "Choose your QIE ID" : "No QIE ID in this wallet"}>
      {names === null ? <Spinner /> : null}
      {names?.map((n) => (
        <button key={n.domainName} className="option" disabled={busy !== null} onClick={() => link(n.domainName)}>
          <span className="option-icon"><QieIdLogo size={22} /></span>
          <span>
            {n.domainName}
            <span className="list-sub" style={{ display: "block", fontWeight: 500 }}>
              {n.domainType === "paid" ? "Premium QIE ID" : "QIE ID"}
            </span>
          </span>
          <span className="chev">{busy === n.domainName ? <Spinner /> : <Icon name="chevron" />}</span>
        </button>
      ))}
      {names?.length === 0 ? (
        <>
          <p className="muted small">
            A QIE ID is your name on QIE, like <strong>yourname.qie</strong>. Get one, then come back and connect the wallet
            that holds it.
          </p>
          <GetQieId variant="primary" />
        </>
      ) : null}
      <details className="manual">
        <summary>My QIE ID isn't listed</summary>
        <div className="manual-row">
          <input
            className="input"
            value={manual}
            onChange={(e) => setManual(e.target.value)}
            placeholder="yourname.qie"
            autoCapitalize="none"
            autoCorrect="off"
          />
          <Button variant="secondary" size="sm" busy={busy === manual} disabled={!manual} onClick={() => link(manual)}>
            Link
          </Button>
        </div>
      </details>
      <p className="muted small">
        <Icon name="lock" size={12} /> You'll sign a message to prove this wallet owns the name. It's free and moves no funds.
      </p>
      {error ? <Notice tone="error">{error}</Notice> : null}
    </Card>
  );
}
