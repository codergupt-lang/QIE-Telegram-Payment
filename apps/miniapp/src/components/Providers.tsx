"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WagmiProvider } from "wagmi";
import { api, type AppConfig } from "@/lib/api";
import { wagmiConfig } from "@/lib/wagmi";
import { captureSessionFromHash, tg } from "@/lib/telegram";
import { Centered, Spinner } from "./ui";

const ConfigContext = createContext<AppConfig | null>(null);

export function useAppConfig(): AppConfig {
  const c = useContext(ConfigContext);
  if (!c) throw new Error("config not loaded");
  return c;
}

export function Providers({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [error, setError] = useState<string | null>(null);
  const queryClient = useMemo(() => new QueryClient(), []);

  useEffect(() => {
    captureSessionFromHash();
    const app = tg();
    app?.ready();
    app?.expand();
    api.get<AppConfig>("/api/config").then(setConfig, (e) => setError(String(e.message ?? e)));
  }, []);

  const wagmi = useMemo(() => (config ? wagmiConfig(config) : null), [config]);

  if (error) return <Centered>Couldn't reach QIEPay: {error}</Centered>;
  if (!config || !wagmi) return <Centered><Spinner /></Centered>;

  return (
    <ConfigContext.Provider value={config}>
      <WagmiProvider config={wagmi}>
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      </WagmiProvider>
    </ConfigContext.Provider>
  );
}
