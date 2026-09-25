import { useEffect, useState } from "react";
import { loadClientConfig, type ClientConfig } from "@/services/config/clientConfig";

/** The API's public client configuration; null until it arrives (or if it can't be fetched). */
export function useClientConfig(): ClientConfig | null {
  const [config, setConfig] = useState<ClientConfig | null>(null);
  useEffect(() => {
    let cancelled = false;
    loadClientConfig().then(
      (loaded) => {
        if (!cancelled) setConfig(loaded);
      },
      () => {
        // Unreachable API: optional features (Google sign-in) stay hidden; the
        // email form reports connection problems itself when used.
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);
  return config;
}
