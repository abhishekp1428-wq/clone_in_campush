import { useContext } from "react";
import type { SessionUser } from "@/services/auth/AuthService";
import { AppContext, type AppContextValue } from "./app-context";

export function useApp(): AppContextValue {
  const context = useContext(AppContext);
  if (!context) throw new Error("useApp must be used inside <AppProvider>.");
  return context;
}

/** The signed-in student, for screens behind <RequireSession>. */
export function useSignedInUser(): SessionUser {
  const { session } = useApp();
  if (session.status !== "signedIn") {
    throw new Error("useSignedInUser must be used on a screen behind <RequireSession>.");
  }
  return session.user;
}
