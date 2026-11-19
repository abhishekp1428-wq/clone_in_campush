import { CloudOff, Loader2 } from "lucide-react";
import { Navigate, Outlet } from "react-router-dom";
import { EmptyState } from "@/components/ui/Feedback";
import { UNREACHABLE_MESSAGE } from "@/services/api";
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
            // The title already says it can't be reached; saying so again
            // underneath read as a stutter (C5).
            body={
              session.message === UNREACHABLE_MESSAGE
                ? "It may be your connection, or us for a moment."
                : session.message
            }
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
  }
}
