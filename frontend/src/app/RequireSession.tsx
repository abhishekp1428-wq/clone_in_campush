import { CloudOff, Loader2 } from "lucide-react";
import { Navigate, Outlet } from "react-router-dom";
import { EmptyState } from "@/components/ui/Feedback";
import { useApp } from "@/state/useApp";
import { ROUTES } from "./routes";

/**
 * Screens that need a signed-in student. The server decides (the session
 * cookie is checked by GET /v1/auth/session); signed-out visitors go to
 * Welcome, and an unreachable API gets a retry instead of a guess.
 */
export function RequireSession() {
  const { session, retrySession } = useApp();

  switch (session.status) {
    case "loading":
      return (
        <div className="flex min-h-app items-center justify-center" role="status" aria-label="Loading">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-hidden />
        </div>
      );
    case "unavailable":
      return (
        <div className="flex min-h-app items-center justify-center">
          <EmptyState
            icon={CloudOff}
            title="Can't reach Campus Crush."
            body={session.message}
            action={
              <button
                type="button"
                onClick={retrySession}
                className="min-h-12 rounded-full bg-primary px-8 text-sm font-semibold text-ink tap"
              >
                Try again
              </button>
            }
          />
        </div>
      );
    case "signedOut":
      return <Navigate to={ROUTES.welcome} replace />;
    case "signedIn":
      return <Outlet />;
    // Signed in without a college: RequireCollege sends them on to the waiting
    // screen, which lives inside this gate because it needs the session.
    case "awaitingCollege":
      return <Outlet />;
  }
}
