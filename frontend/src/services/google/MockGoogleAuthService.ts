// Simulated Google sign-in. Nothing contacts Google: the account chooser is the
// sign-up screen's GoogleOAuthPopup, and connections are timed promises.
import { simulateLatency } from "@/services/latency";
import type {
  GoogleAuthService,
  GoogleConnectResult,
  GoogleSignInSession,
} from "./GoogleAuthService";

const CONNECT_LATENCY_MS = 900;

class MockGoogleSignInSession implements GoogleSignInSession {
  private customAccountAttempts = 0;

  async connect(_signal?: AbortSignal): Promise<GoogleConnectResult> {
    await simulateLatency(CONNECT_LATENCY_MS);
    return { ok: true };
  }

  // The first completed "another account" connection of each session fails, so
  // the prototype can demonstrate the connection-error screen and its retry.
  async connectAccount(
    _email: string,
    signal?: AbortSignal,
  ): Promise<GoogleConnectResult> {
    await simulateLatency(CONNECT_LATENCY_MS);
    if (signal?.aborted) return { ok: false };
    this.customAccountAttempts += 1;
    return this.customAccountAttempts === 1 ? { ok: false } : { ok: true };
  }
}

export class MockGoogleAuthService implements GoogleAuthService {
  startSignIn(): GoogleSignInSession {
    return new MockGoogleSignInSession();
  }
}
