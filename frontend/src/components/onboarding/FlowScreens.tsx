// Full-screen moments between onboarding questions.
import { motion } from "framer-motion";
import { LogoMark } from "@/components/brand/Logo";
import { RevealText } from "@/components/motion/RevealText";
import { EASE_OUT_QUINT } from "@/lib/motion";
import { ContinueButton } from "./StepShell";

export function OnboardingIntro({ onStart }: { onStart: () => void }) {
  return (
    <div className="flex min-h-app flex-col px-6 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
      <div className="flex flex-1 flex-col justify-center">
        <motion.div
          initial={{ opacity: 0, y: 14, scale: 0.85, rotate: -8 }}
          animate={{ opacity: 1, y: 0, scale: 1, rotate: 0 }}
          transition={{ type: "spring", stiffness: 260, damping: 22, delay: 0.05 }}
          className="self-start"
        >
          <LogoMark className="h-12 w-12" sizes="48px" />
        </motion.div>
        <h1 className="mt-6 font-display text-[2.4rem] leading-[1.12]">
          <RevealText text="Let's make your profile." delay={0.18} />
        </h1>
        <motion.p
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.55, duration: 0.5, ease: EASE_OUT_QUINT }}
          className="mt-3 text-base text-muted-foreground"
        >
          A few things about you, then we'll introduce you to your campus.
        </motion.p>
      </div>
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.7, duration: 0.5, ease: EASE_OUT_QUINT }}
      >
        <ContinueButton onClick={onStart} label="Let's go" />
      </motion.div>
    </div>
  );
}

/** A one-line breather between chapters of questions; advances on its own. */
export function ChapterTransition({ text }: { text: string }) {
  return (
    <div className="flex min-h-app flex-col items-center justify-center px-10">
      <p className="text-center font-display text-[1.7rem] leading-snug">
        <RevealText text={text} delay={0.08} stagger={0.045} duration={0.55} />
      </p>
      <motion.span
        aria-hidden
        className="mt-5 h-[2px] w-12 origin-center rounded-full bg-primary/60"
        initial={{ scaleX: 0, opacity: 0 }}
        animate={{ scaleX: 1, opacity: 1 }}
        transition={{ delay: 0.3, duration: 0.6, ease: EASE_OUT_QUINT }}
      />
    </div>
  );
}
