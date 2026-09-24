import { motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, Compass } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { LogoMark } from "@/components/brand/Logo";
import { useApp } from "@/state/useApp";

const EASE = [0.2, 0.8, 0.2, 1] as const;

/** A link that leads nowhere: say so kindly, and offer the two ways out. */
export default function NotFound() {
  const location = useLocation();
  const navigate = useNavigate();
  const reduce = useReducedMotion();
  const { onboardingComplete } = useApp();
  const canGoBack = location.key !== "default";

  return (
    <div className="relative flex min-h-app items-center justify-center overflow-hidden bg-background px-6">
      <div className="pointer-events-none absolute inset-0" aria-hidden>
        <div className="glow absolute -right-28 -top-28 h-80 w-80 text-primary/25" />
        <div className="glow absolute -bottom-24 -left-24 h-72 w-72 text-plum/15" />
      </div>
      <motion.div
        initial={{ opacity: 0, y: reduce ? 0 : 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: EASE }}
        className="relative w-full max-w-sm text-center"
      >
        <LogoMark className="mx-auto h-14 w-14" />
        <p className="mt-6 text-xs font-semibold uppercase tracking-[0.2em] text-primary-ink">Page not found</p>
        <h1 className="mt-3 font-display text-[2.1rem] leading-[1.08] tracking-tight text-balance">
          This page isn't on the <span className="italic text-primary">map.</span>
        </h1>
        <p className="mt-3 text-[0.95rem] leading-relaxed text-muted-foreground">
          The link may be old, or the page has moved. Everything else is right where you left it.
        </p>
        <div className="mt-8 flex flex-col gap-3">
          <button
            type="button"
            onClick={() => navigate(onboardingComplete ? ROUTES.discover : ROUTES.root, { replace: true })}
            className="flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-foreground text-sm font-semibold text-background transition-[filter] hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            <Compass className="h-4 w-4" aria-hidden />
            {onboardingComplete ? "Back to Discover" : "Go to the start"}
          </button>
          {canGoBack && (
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full text-sm font-semibold text-foreground/80 ring-1 ring-border transition-colors hover:bg-card"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden /> Go back
            </button>
          )}
        </div>
      </motion.div>
    </div>
  );
}
