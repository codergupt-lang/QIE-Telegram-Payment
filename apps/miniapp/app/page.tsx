"use client";

import dynamic from "next/dynamic";

// Wallet libraries touch `window`, so the app renders on the client only.
const App = dynamic(() => import("@/components/App"), { ssr: false });

export default function Page() {
  return <App />;
}
