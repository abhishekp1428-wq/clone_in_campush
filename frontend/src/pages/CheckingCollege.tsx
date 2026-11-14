import { motion } from "framer-motion";
import { BadgeCheck, Loader2, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { InlineError } from "@/components/ui/Feedback";
import { SPRING } from "@/lib/motion";
import { idCheckService } from "@/services";
import { describeError } from "@/services/api";
import { useApp } from "@/state/useApp";
import type { IdCheck } from "@/services/idcheck/IdCheckService";

/** How often the screen asks, while someone is sitting on it. */
const ASK_EVERY_MS = 20_000;

/**
 * Where a student waits while a person looks at their college ID.
 *
 * They joined with an address their college doesn't issue, so nothing has
 * proved which campus they're at yet — and a campus is what the whole app is
 * made of. This is the one screen they can reach until that's settled, and it
 * exists so the wait reads as a queue rather than as a broken app.
 */
export default function CheckingCollege() {
  const navigate = useNavigate();
  const { session, retrySession } = useApp();
  const [check, setCheck] = useState<IdCheck | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);

  // The session is what actually changes when the card is approved: the server
  // starts reporting a college, and RequireCollege stops holding them here.
  const ask = useCallback(async () => {
    setAsking(true);
    setProblem(null);
    try {
      setCheck(await idCheckService.status());
      retrySession();
    } catch (error) {
      setProblem(describeError(error));
    } finally {
      setAsking(false);
    }
  }, [retrySession]);

  useEffect(() => {
    void ask();
    const timer = window.setInterval(() => void ask(), ASK_EVERY_MS);
    return () => window.clearInterval(timer);
  }, [ask]);

  useEffect(() => {
    if (session.status === "signedIn") navigate(ROUTES.onboarding, { replace: true });
  }, [session.status, navigate]);

  const refused = check?.status === "rejected";

  return (
    <div className="flex min-h-app flex-col px-6 pt-[max(2.5rem,env(safe-area-inset-top))]">
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={SPRING.sheet}
        className="flex flex-1 flex-col items-center text-center"
      >
        <span className="mt-10 flex h-16 w-16 items-center justify-center rounded-full bg-primary/15 text-primary-ink">
          {refused ? <RefreshCw className="h-7 w-7" /> : <BadgeCheck className="h-7 w-7" />}
        </span>

        <h1 className="mt-6 font-display text-3xl leading-tight">
          {refused ? "We couldn't read your card." : "We're checking your college."}
        </h1>
        <p className="mt-3 max-w-[32ch] text-sm leading-relaxed text-muted-foreground">
          {refused
            ? check?.reason ||
              "Send a clearer photo of your college ID and we'll take another look."
            : "Someone is looking at your college ID. It usually takes a few hours, and you'll come straight in once it's done."}
        </p>

        {problem && <InlineError title={problem} className="mt-5" />}

        <div className="mt-8 flex w-full max-w-xs flex-col gap-2">
          {refused ? (
            <button
              type="button"
              onClick={() => navigate(ROUTES.signup)}
              className="min-h-12 rounded-full bg-primary text-sm font-semibold text-ink tap"
            >
              Send another photo
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void ask()}
              disabled={asking}
              className="flex min-h-12 items-center justify-center gap-2 rounded-full bg-primary text-sm font-semibold text-ink disabled:opacity-70 tap"
            >
              {asking && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              {asking ? "Checking…" : "Check again"}
            </button>
          )}
        </div>

        <p className="mt-auto pb-8 pt-10 max-w-[34ch] text-[0.77rem] leading-relaxed text-muted-foreground">
          Campus Crush is one college at a time, so we have to know which one
          you're at before you can see anyone.
        </p>
      </motion.div>
    </div>
  );
}
