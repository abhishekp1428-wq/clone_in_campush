// Runtime configuration published by the API (/v1/meta/client-config). One
// frontend build serves every environment, and the server decides things like
// whether Google sign-in is on.
import { api } from "@/services/api";
import type { ClientConfigDto } from "@/services/api/types";

export type ClientConfig = ClientConfigDto;

let pending: Promise<ClientConfig> | null = null;

/** Fetched once per page load; a failed fetch is retried by the next caller. */
export function loadClientConfig(): Promise<ClientConfig> {
  if (!pending) {
    pending = api.get<ClientConfig>("/v1/meta/client-config").catch((error: unknown) => {
      pending = null;
      throw error;
    });
  }
  return pending;
}
