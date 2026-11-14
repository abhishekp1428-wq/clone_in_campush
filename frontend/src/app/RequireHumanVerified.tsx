import { Navigate, Outlet } from "react-router-dom";
import { useApp } from "@/state/useApp";
import { ROUTES } from "./routes";

/**
 * Onboarding and the app need a passed human check (inside <RequireSession>).
 * The flag comes from the server; without it, sign-up resumes at the check.
 */
export function RequireHumanVerified() {
  const { session } = useApp();
  if (session.status !== "signedIn" || !session.user.humanVerified) {
    return <Navigate to={ROUTES.signup} replace />;
  }
  return <Outlet />;
}
