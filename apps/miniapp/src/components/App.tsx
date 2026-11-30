"use client";

import { useEffect, useState } from "react";
import { startParam } from "@/lib/telegram";
import { Providers } from "./Providers";
import { PayView } from "./PayView";
import { ClaimView } from "./ClaimView";
import { RefundView } from "./RefundView";
import { HomeView } from "./HomeView";
import { LinkView } from "./LinkView";
import { Panel } from "./ui";

/** Routes on the Telegram start parameter: c_<card>, k_<deposit>, link, refund. */
function Router() {
  const [param, setParam] = useState<string | null | undefined>(undefined);
  useEffect(() => setParam(startParam()), []);
  if (param === undefined) return null;

  if (param?.startsWith("c_")) return <PayView cardId={param.slice(2)} />;
  if (param?.startsWith("k_")) return <ClaimView depositId={param.slice(2)} />;
  if (param === "refund") return <RefundView />;
  if (param === "link") {
    return (
      <main className="page">
        <header className="hero">
          <p className="eyebrow">QIEPay</p>
          <h1>Link your QIE ID</h1>
          <p className="muted">Then anyone can pay your @handle, and your cards show your verified badge and trust score.</p>
        </header>
        <Panel>
          <LinkView />
        </Panel>
      </main>
    );
  }
  return <HomeView go={setParam} />;
}

export default function App() {
  return (
    <Providers>
      <Router />
    </Providers>
  );
}
