import { Navigate, Outlet } from "react-router-dom";
import { useApp } from "@/state/useApp";
import { ROUTES } from "./routes";

/** Keeps the tabs behind a finished profile (inside <RequireSession>): unfinished ones resume onboarding. */
export function RequireOnboarding() {
  const { onboardingComplete } = useApp();
  if (!onboardingComplete) return <Navigate to={ROUTES.onboarding} replace />;
  return <Outlet />;
}
