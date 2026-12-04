import { Navigate, Outlet } from "react-router-dom";
import { fullyVerified } from "@/services/auth/AuthService";
import { useApp } from "@/state/useApp";
import { ROUTES } from "./routes";

/**
 * Onboarding and the app need a passed live check and an approved college ID
 * or library card (inside <RequireSession>). The flags come from the server;
 * without them, sign-up resumes at whichever check is left.
 */
export function RequireHumanVerified() {
  const { session } = useApp();
  if (session.status !== "signedIn" || !fullyVerified(session.user)) {
    return <Navigate to={ROUTES.signup} replace />;
  }
  return <Outlet />;
}
