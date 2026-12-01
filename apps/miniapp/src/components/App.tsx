"use client";

import { useEffect, useState } from "react";
import { isSignedIn, startParam, tg } from "@/lib/telegram";
import { Providers } from "./Providers";
import { PayView } from "./PayView";
import { ClaimView } from "./ClaimView";
import { RefundView } from "./RefundView";
import { HomeView } from "./HomeView";
import { LinkView } from "./LinkView";
import { GuideView } from "./GuideView";
import { Card, Icon } from "./ui";
import { Shell } from "./Site";
import { LandingView } from "./LandingView";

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
  // Outside Telegram with no session: the public website.
  if (!tg() && !isSignedIn()) return <LandingView />;
  return <HomeView go={setParam} />;
}

function LinkPage() {
  return (
    <Shell>
      <Card className="hero">
        <p className="eyebrow"><Icon name="link" size={15} /> Link your QIE ID</p>
        <h1>Get paid by @handle</h1>
        <p className="hero-sub">Once linked, payments to your @handle go straight to your QIE ID, and your cards show your trust score.</p>
      </Card>
      <LinkView />
    </Shell>
  );
}

export default function App() {
  return (
    <Providers>
      <Router />
    </Providers>
  );
}
