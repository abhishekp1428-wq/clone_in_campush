import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { LogoMark } from "@/components/brand/Logo";
import { Aurora } from "@/components/motion/Aurora";
import { RevealText } from "@/components/motion/RevealText";

/** Total time on screen (ms); within the 0.7–1.4s the first arrival should take. */
const INTRO_MS = { normal: 1350, reduced: 600 };
const SECOND_LINE_MS = 560;

/**
 * The first arrival in Discover after onboarding: "You're all set." then
 * "Let's meet your campus.", then the cards. Shown once. `onReveal` fires as
 * the overlay starts fading, so the cards are already there underneath.
 */
export function DiscoverIntro({ onReveal, onDone }: { onReveal: () => void; onDone: () => void }) {
  const reduce = useReducedMotion();
  const [secondLine, setSecondLine] = useState(false);
  const [visible, setVisible] = useState(true);
  const onRevealRef = useRef(onReveal);
  useEffect(() => {
    onRevealRef.current = onReveal;
  });

  useEffect(() => {
    const second = window.setTimeout(() => setSecondLine(true), reduce ? 200 : SECOND_LINE_MS);
    const done = window.setTimeout(
      () => {
        setVisible(false);
        onRevealRef.current();
      },
      reduce ? INTRO_MS.reduced : INTRO_MS.normal,
    );
    return () => {
      window.clearTimeout(second);
      window.clearTimeout(done);
    };
  }, [reduce]);

  return (
    <AnimatePresence onExitComplete={onDone}>
      {visible && (
        <motion.div
          key="discover-intro"
          initial={{ opacity: 1 }}
          // Opens outward onto the cards underneath.
          exit={{ opacity: 0, scale: 1.04, transition: { duration: 0.4, ease: [0.4, 0, 1, 1] } }}
          className="fixed inset-0 z-40 flex flex-col items-center justify-center overflow-hidden gradient-warm px-10 text-center"
          role="status"
          aria-live="polite"
        >
          <Aurora tone="dawn" />
          <motion.div
            className="relative"
            initial={{ scale: 0.6, rotate: -10, opacity: 0 }}
            animate={{ scale: 1, rotate: 0, opacity: 1 }}
            transition={{ type: "spring", stiffness: 280, damping: 20 }}
          >
            <span
              aria-hidden
              className="glow absolute -inset-10 animate-breathe rounded-full text-primary/25"
            />
            <LogoMark className="relative h-14 w-14" />
          </motion.div>
          <div className="relative mt-6 h-20 w-full">
            <AnimatePresence mode="wait" initial={false}>
              <motion.p
                key={secondLine ? "campus" : "set"}
                exit={{ opacity: 0, y: -10, transition: { duration: 0.18 } }}
                className="absolute inset-x-0 font-display text-[1.9rem] leading-tight"
              >
                {secondLine ? (
                  <RevealText text="Let's meet your campus." stagger={0.05} duration={0.5} />
                ) : (
                  <RevealText text="You're all set." delay={0.05} stagger={0.045} duration={0.42} />
                )}
              </motion.p>
            </AnimatePresence>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
