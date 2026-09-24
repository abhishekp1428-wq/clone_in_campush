import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Check } from "lucide-react";

/** Shown after the liveness check passes. */
export function VerificationSuccessStep({ onContinue }: { onContinue: () => void }) {
  const reduce = useReducedMotion();
  return (
    <div className="flex h-full flex-1 flex-col items-center justify-center text-center">
      <div className="relative flex h-20 w-20 items-center justify-center">
        <motion.span
          initial={reduce ? false : { scale: 0.8, opacity: 0.4 }}
          animate={{ scale: [0.8, 1.4], opacity: [0.4, 0] }}
          transition={{ duration: 1.6, repeat: Infinity, ease: "easeOut" }}
          className="absolute inset-0 rounded-full border-2 border-emerald-400"
          aria-hidden
        />
        <motion.div
          initial={reduce ? { opacity: 0 } : { scale: 0.5, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: "spring", stiffness: 260, damping: 20 }}
          className="flex h-20 w-20 items-center justify-center rounded-full bg-emerald-500/12"
        >
          <motion.span
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{
              delay: reduce ? 0 : 0.15,
              type: "spring",
              stiffness: 300,
              damping: 18,
            }}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-emerald-500 text-white"
          >
            <Check className="h-6 w-6" strokeWidth={3} />
          </motion.span>
        </motion.div>
      </div>
      <h1 className="mt-6 font-display text-3xl leading-tight">You're verified.</h1>
      <p className="mt-2 max-w-[30ch] text-sm leading-relaxed text-muted-foreground">
        Your account is ready. Let's build your profile.
      </p>
      <motion.button
        type="button"
        whileTap={{ scale: 0.98 }}
        onClick={onContinue}
        className="mt-8 flex items-center gap-2 rounded-full bg-foreground px-8 py-4 text-sm font-semibold text-background transition-[filter] hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        Continue <ArrowRight className="h-4 w-4" aria-hidden />
      </motion.button>
    </div>
  );
}
