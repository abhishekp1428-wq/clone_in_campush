import { Navigate, Outlet } from "react-router-dom";
import { useApp } from "@/state/useApp";
import { ROUTES } from "./routes";

/** Keeps the signed-in tabs behind a finished profile; everyone else goes to Welcome. */
export function RequireOnboarding() {
  const { onboardingComplete } = useApp();
  if (!onboardingComplete) return <Navigate to={ROUTES.welcome} replace />;
  return <Outlet />;
}
