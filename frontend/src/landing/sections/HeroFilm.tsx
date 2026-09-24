import { AnimatePresence, motion, useInView, useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { PhoneFrame } from "../components/PhoneFrame";
import { DiscoverScreen } from "../screens/DiscoverScreen";
import { DuoScreen } from "../screens/DuoScreen";
import { MatchScreen } from "../screens/MatchScreen";

/** The loop the phone plays: the whole product in about eleven seconds. */
const SCENES = [
  { id: "discover", label: "Discover", ms: 3200 },
  { id: "like", label: "Like", ms: 1100 },
  { id: "match", label: "Match", ms: 3200 },
  { id: "duo", label: "Duo", ms: 3600 },
] as const;

type Screen = "discover" | "match" | "duo";

const screenFor = (scene: (typeof SCENES)[number]["id"]): Screen =>
  scene === "match" ? "match" : scene === "duo" ? "duo" : "discover";

/**
 * A short product film on a real-UI phone: someone on Discover, a like, the
 * match, the Duo you share. It plays only while on screen; the steps below it
 * name what's happening and can be tapped to jump.
 */
export function HeroFilm({ className }: { className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.35 });
  const reduce = useReducedMotion();
  const [index, setIndex] = useState(0);
  const scene = SCENES[index] ?? SCENES[0];
  const screen = screenFor(scene.id);

  useEffect(() => {
    if (!inView) return;
    // Reduced motion: the same story, just slower and without the fly-away.
    const timer = window.setTimeout(
      () => setIndex((current) => (current + 1) % SCENES.length),
      reduce ? scene.ms * 1.6 : scene.ms,
    );
    return () => window.clearTimeout(timer);
  }, [index, inView, reduce, scene.ms]);

  return (
    <div ref={ref} className={className}>
      <PhoneFrame label="Campus Crush on a phone: a profile on Discover, a like, the match, then the Duo you share.">
        <AnimatePresence initial={false}>
          <motion.div
            key={screen}
            className="absolute inset-0"
            initial={{ opacity: 0, scale: 1.03 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          >
            {screen === "discover" ? (
              <DiscoverScreen liked={scene.id === "like" && !reduce} />
            ) : screen === "match" ? (
              <MatchScreen />
            ) : (
              <DuoScreen />
            )}
          </motion.div>
        </AnimatePresence>
      </PhoneFrame>

      <ol className="mt-6 flex items-center justify-center gap-1.5" aria-label="What the phone is showing">
        {SCENES.map((step, i) => {
          const current = i === index;
          return (
            <li key={step.id} className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setIndex(i)}
                aria-current={current ? "step" : undefined}
                className={cn(
                  // The pill stays small; its tap area reaches 44px tall for thumbs.
                  "relative rounded-full px-3 py-1.5 text-xs font-semibold outline-none transition-colors duration-300 after:absolute after:inset-x-0 after:-inset-y-2 after:content-[''] focus-visible:ring-2 focus-visible:ring-primary",
                  current ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {step.label}
              </button>
              {i < SCENES.length - 1 && <span className="h-px w-3 bg-border" aria-hidden />}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
