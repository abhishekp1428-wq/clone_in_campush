import { Navigate, Outlet } from "react-router-dom";
import { useApp } from "@/state/useApp";
import { ROUTES } from "./routes";

/**
 * The app itself needs a college (inside <RequireSession>).
 *
 * A student whose college hasn't issued them an address yet signs up with any
 * email and proves the college with a photograph of their ID. Until a person
 * has looked at it they have a real account and a real session, and nothing to
 * see: Discover, Matches, Campus and the rest all belong to one campus, and the
 * server refuses every one of them. Sending them to the waiting screen is the
 * difference between "we're checking" and a wall of errors.
 */
export function RequireCollege() {
  const { session } = useApp();
  if (session.status === "awaitingCollege") return <Navigate to={ROUTES.checking} replace />;
  return <Outlet />;
}
