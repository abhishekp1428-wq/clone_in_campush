import { useContext } from "react";
import type { MemberUser, SessionUser } from "@/services/auth/AuthService";
import { AppContext, type AppContextValue } from "./app-context";

export function useApp(): AppContextValue {
  const context = useContext(AppContext);
  if (!context) throw new Error("useApp must be used inside <AppProvider>.");
  return context;
}

/**
 * Whoever is signed in, college or not, for the few screens that run before one
 * is known: the gates, and the screen where a student waits for their college
 * ID to be looked at. Everything else wants `useSignedInUser`.
 */
export function useAccount(): SessionUser | null {
  const { session } = useApp();
  if (session.status === "signedIn" || session.status === "awaitingCollege") return session.user;
  return null;
}

/** The signed-in student (with their verified college), for screens behind <RequireSession>. */
export function useSignedInUser(): MemberUser {
  const { session } = useApp();
  if (session.status !== "signedIn") {
    throw new Error("useSignedInUser must be used on a screen behind <RequireSession>.");
  }
  return session.user;
}
