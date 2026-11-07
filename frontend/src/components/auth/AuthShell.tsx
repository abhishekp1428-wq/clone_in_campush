import { motion } from "framer-motion";
import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
import { Logo } from "@/components/brand/Logo";

interface AuthShellProps {
  /** Omit to hide the back button (a spacer keeps the header aligned). */
  onBack?: () => void;
  children: ReactNode;
}

/** Shared frame for the login and sign-up screens: back button, logo, then the board. */
export function AuthShell({ onBack, children }: AuthShellProps) {
  return (
    <div className="relative min-h-app overflow-hidden bg-background">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.38, ease: [0.2, 0.8, 0.2, 1] }}
        className="relative mx-auto flex min-h-app w-full max-w-md flex-col px-6 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]"
      >
        <div className="flex items-center justify-between">
          {onBack ? (
            <button
              type="button"
              onClick={onBack}
              aria-label="Back"
              className="flex h-11 w-11 items-center justify-center rounded-full bg-card ring-1 ring-border transition hover:bg-muted tap"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          ) : (
            <span className="h-11 w-11" />
          )}
          <Logo showWord={false} markClass="h-9 w-9" />
        </div>
        <div className="flex flex-1 flex-col pt-10">{children}</div>
      </motion.div>
    </div>
  );
}
