import { Navigate, Outlet } from "react-router-dom";
import { useSignedInUser } from "@/state/useApp";
import { ROUTES } from "./routes";

/**
 * Onboarding and the app need a passed human check (inside <RequireSession>).
 * The flag comes from the server; without it, sign-up resumes at the check.
 */
export function RequireHumanVerified() {
  const user = useSignedInUser();
  if (!user.humanVerified) return <Navigate to={ROUTES.signup} replace />;
  return <Outlet />;
}
