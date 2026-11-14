import { Navigate, Outlet } from "react-router-dom";
import { useAccount } from "@/state/useApp";
import { ROUTES } from "./routes";

/**
 * Onboarding and the app need a passed human check (inside <RequireSession>).
 * The flag comes from the server; without it, sign-up resumes at the check.
 */
export function RequireHumanVerified() {
  // Not `useSignedInUser`: a student waiting for their college ID to be
  // approved is signed in without a college, and still has to have passed
  // this check.
  const user = useAccount();
  if (!user?.humanVerified) return <Navigate to={ROUTES.signup} replace />;
  return <Outlet />;
}
