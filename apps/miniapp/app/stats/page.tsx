"use client";

import dynamic from "next/dynamic";

const Stats = dynamic(
  async () => {
    const [{ Providers }, { StatsView }] = await Promise.all([import("@/components/Providers"), import("@/components/StatsView")]);
    return function StatsPage() {
      return (
        <Providers>
          <StatsView />
        </Providers>
      );
    };
  },
  { ssr: false },
);

export default function Page() {
  return <Stats />;
}
