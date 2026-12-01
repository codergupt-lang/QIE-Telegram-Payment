"use client";

import { useEffect, useState } from "react";
import { startParam } from "@/lib/telegram";
import { Providers } from "./Providers";
import { PayView } from "./PayView";
import { ClaimView } from "./ClaimView";
import { RefundView } from "./RefundView";
import { HomeView } from "./HomeView";
import { LinkView } from "./LinkView";
import { GuideView } from "./GuideView";
import { Card, Footer, Icon, TopBar } from "./ui";
import { useAppConfig } from "./Providers";

/** Routes on the Telegram start parameter: c_<card>, k_<deposit>, link, refund. */
function Router() {
  const [param, setParam] = useState<string | null | undefined>(undefined);
  useEffect(() => setParam(startParam()), []);
  useEffect(() => {
    if (param !== undefined && !param?.startsWith("guide_")) window.scrollTo(0, 0);
  }, [param]);
  if (param === undefined) return null;

  if (param?.startsWith("c_")) return <PayView cardId={param.slice(2)} />;
  if (param?.startsWith("k_")) return <ClaimView depositId={param.slice(2)} />;
  if (param === "refund") return <RefundView />;
  if (param === "link") return <LinkPage />;
  if (param === "guide" || param?.startsWith("guide_")) return <GuideView section={param.slice(6) || undefined} />;
  return <HomeView go={setParam} />;
}

function LinkPage() {
  const cfg = useAppConfig();
  return (
    <main className="page">
      <TopBar network={cfg.chainName} />
      <Card className="hero">
        <p className="eyebrow"><Icon name="link" size={15} /> Link your QIE ID</p>
        <h1>Get paid by @handle</h1>
        <p className="hero-sub">Once linked, payments to your @handle go straight to your QIE ID, and your cards show your trust score.</p>
      </Card>
      <LinkView />
      <Footer />
    </main>
  );
}

export default function App() {
  return (
    <Providers>
      <Router />
    </Providers>
  );
}
