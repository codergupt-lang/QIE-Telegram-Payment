"use client";

import dynamic from "next/dynamic";

// Shareable guide page (also reachable inside the Mini App via the "guide" start parameter).
const Guide = dynamic(
  async () => {
    const [{ Providers }, { GuideView }] = await Promise.all([import("@/components/Providers"), import("@/components/GuideView")]);
    return function GuidePage() {
      const section = typeof window !== "undefined" ? window.location.hash.slice(1) || undefined : undefined;
      return (
        <Providers>
          <GuideView section={section} />
        </Providers>
      );
    };
  },
  { ssr: false },
);

export default function Page() {
  return <Guide />;
}
