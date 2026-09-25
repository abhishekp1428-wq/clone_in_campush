import { useContext } from "react";
import type { MemberUser } from "@/services/auth/AuthService";
import { AppContext, type AppContextValue } from "./app-context";

export function useApp(): AppContextValue {
  const context = useContext(AppContext);
  if (!context) throw new Error("useApp must be used inside <AppProvider>.");
  return context;
}

/** The signed-in student (with their verified college), for screens behind <RequireSession>. */
export function useSignedInUser(): MemberUser {
  const { session } = useApp();
  if (session.status !== "signedIn") {
    throw new Error("useSignedInUser must be used on a screen behind <RequireSession>.");
  }
  return session.user;
}
