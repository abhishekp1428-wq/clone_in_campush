import confetti from "canvas-confetti";
import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { LogoMark } from "@/components/brand/Logo";
import { Aurora } from "@/components/motion/Aurora";
import { RevealText } from "@/components/motion/RevealText";
import { useStableCallback } from "@/hooks/useStableCallback";
import { EASE_OUT_QUINT } from "@/lib/motion";

/** When each beat lands, in seconds from the start. */
const BEAT = {
  logo: 0.15,
  burst: 0.45,
  title: 0.6,
  cannons: 0.75,
  name: 0.85,
  heartbeat: 1.15,
  subtitle: 1.35,
  petals: 1.6,
  hint: 1.8,
} as const;

/** Moves on by itself after this long; a tap moves on sooner (after TAP_READY_MS). */
const AUTO_CONTINUE_MS = { normal: 4000, reduced: 2200 };
const TAP_READY_MS = 1100;
/** The confetti worker starts here, well before the first burst. */
const CONFETTI_READY_MS = 200;

// The brand palette, as hex for the confetti canvas.
const GOLD = "#E7B96A";
const ROSE = "#EC657B";
const BLUSH = "#F9B8C3";
const CREAM = "#FFF6E9";
const LILAC = "#D0A6DD";
const PALETTE = [GOLD, ROSE, BLUSH, CREAM, LILAC];

const HEART_PATH =
  "M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z";
/**
 * Scales the heart (x 2–22, y 3–21.35) to confetti size, 10 units, and centres
 * it. Without it canvas-confetti measures the path by testing 250,000 points
 * on the main thread, which would stall the start of the celebration.
 */
const HEART_MATRIX = [0.5, 0, 0, 0.5, -6, -6.1];

let shapes: confetti.Shape[] | undefined;
/** Mostly hearts, some round and square paper. */
function confettiShapes(): confetti.Shape[] {
  if (!shapes) {
    try {
      const heart = confetti.shapeFromPath({
        path: HEART_PATH,
        // The library's types say DOMMatrix, but it only draws paths whose matrix
        // is a plain array (`Array.isArray(fetti.shape.matrix)` in its renderer).
        matrix: HEART_MATRIX as unknown as DOMMatrix,
      });
      shapes = [heart, heart, "circle", "square"];
    } catch {
      shapes = ["circle", "square"]; // No Path2D: round and square paper only.
    }
  }
  return shapes;
}

const BURSTS: readonly { at: number; options: confetti.Options }[] = [
  // Hearts bloom out of the logo as it lands…
  {
    at: BEAT.burst,
    options: { particleCount: 46, spread: 360, startVelocity: 24, gravity: 0.55, decay: 0.92, ticks: 240, scalar: 1.1, origin: { x: 0.5, y: 0.4 } },
  },
  // …two soft cannons answer from the bottom corners…
  {
    at: BEAT.cannons,
    options: { particleCount: 36, angle: 62, spread: 56, startVelocity: 54, gravity: 0.9, drift: 0.2, ticks: 320, scalar: 0.95, origin: { x: -0.05, y: 1 } },
  },
  {
    at: BEAT.cannons + 0.08,
    options: { particleCount: 36, angle: 118, spread: 56, startVelocity: 54, gravity: 0.9, drift: -0.2, ticks: 320, scalar: 0.95, origin: { x: 1.05, y: 1 } },
  },
  // …and a last few petals drift down across the top.
  ...[0.15, 0.5, 0.85].map((x, i) => ({
    at: BEAT.petals + i * 0.14,
    options: { particleCount: 9, angle: 270, spread: 100, startVelocity: 4, gravity: 0.35, drift: (0.5 - x) * 0.6, ticks: 480, scalar: 0.9, origin: { x, y: -0.06 } },
  })),
];

// Faint stars scattered deterministically, twinkling out of step.
const STARS = Array.from({ length: 16 }, (_, i) => ({
  left: 6 + ((i * 37) % 88),
  top: 8 + ((i * 53) % 80),
  size: 2 + (i % 3),
  delay: (i * 0.41) % 2.8,
  color: [GOLD, ROSE, CREAM][i % 3] ?? CREAM,
}));

interface CelebrationProps {
  name: string;
  /** Called once, when the moment ends by itself or the student taps on. */
  onContinue: () => void;
}

/**
 * "You're all set" — the finish line of onboarding. The logo lands with a glow
 * and a ripple, hearts bloom out of it, the words rise into place and the name
 * arrives in gold. Confetti draws in a web worker (canvas-confetti), so the
 * text animations never compete with it for the main thread.
 */
export function Celebration({ name, onContinue }: CelebrationProps) {
  const reduce = useReducedMotion();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [tapReady, setTapReady] = useState(false);
  const finished = useRef(false);
  const finish = useStableCallback(() => {
    if (finished.current) return;
    finished.current = true;
    onContinue();
  });

  useEffect(() => {
    const auto = window.setTimeout(
      finish,
      reduce ? AUTO_CONTINUE_MS.reduced : AUTO_CONTINUE_MS.normal,
    );
    const ready = window.setTimeout(() => setTapReady(true), TAP_READY_MS);
    return () => {
      window.clearTimeout(auto);
      window.clearTimeout(ready);
    };
  }, [finish, reduce]);

  useEffect(() => {
    const element = canvas.current;
    if (!element || reduce) return;
    let fire: confetti.CreateTypes | null = null;
    const timers = [
      // Start the worker once the first frames are out, not in the tap that got here.
      window.setTimeout(() => {
        try {
          fire = confetti.create(element, {
            resize: true,
            useWorker: true,
            disableForReducedMotion: true,
          });
          confettiShapes();
        } catch {
          // No confetti is better than no celebration.
        }
      }, CONFETTI_READY_MS),
      ...BURSTS.map(({ at, options }) =>
        window.setTimeout(
          () => void fire?.({ ...options, shapes: confettiShapes(), colors: PALETTE }),
          at * 1000,
        ),
      ),
      // A small haptic "ta-da" where phones support it.
      window.setTimeout(() => {
        if ("vibrate" in navigator) navigator.vibrate([12, 50, 18]);
      }, BEAT.burst * 1000),
    ];
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      fire?.reset();
    };
  }, [reduce]);

  return (
    <motion.div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden gradient-ink px-8 text-white"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: { duration: 0.5 } }}
      exit={{ opacity: 0, scale: 1.06, transition: { duration: 0.45, ease: [0.4, 0, 1, 1] } }}
      onClick={() => {
        if (tapReady) finish();
      }}
    >
      <Aurora tone="night" />
      <div aria-hidden className="pointer-events-none absolute inset-0">
        {STARS.map((star, i) => (
          <span
            key={i}
            className="absolute animate-twinkle rounded-full"
            style={{
              left: `${star.left}%`,
              top: `${star.top}%`,
              width: star.size,
              height: star.size,
              background: star.color,
              boxShadow: `0 0 ${star.size * 3}px ${star.color}`,
              animationDelay: `${star.delay}s`,
            }}
          />
        ))}
      </div>
      <canvas
        ref={canvas}
        aria-hidden
        className="pointer-events-none absolute inset-0 z-10 h-full w-full"
      />

      <div className="relative z-20 flex flex-col items-center text-center" aria-live="polite">
        <div className="relative h-24 w-24">
          {/* A warm glow blooms behind the logo, then keeps breathing. */}
          <motion.span
            aria-hidden
            className="absolute -inset-24"
            initial={{ scale: 0.3, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ delay: 0.1, duration: 1.1, ease: EASE_OUT_QUINT }}
          >
            <span
              className="absolute inset-0 animate-breathe rounded-full"
              style={{
                background:
                  "radial-gradient(closest-side, hsl(350 85% 62% / 0.55), hsl(38 90% 60% / 0.16) 58%, transparent)",
              }}
            />
          </motion.span>
          {/* Two ripples leave the logo as it lands. */}
          {[0, 1].map((i) => (
            <motion.span
              key={i}
              aria-hidden
              className="absolute inset-0 rounded-2xl border border-white/40"
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: [0.8, 2.6], opacity: [0.7, 0] }}
              transition={{ delay: BEAT.burst + i * 0.2, duration: 1.4, ease: "easeOut" }}
            />
          ))}
          <motion.div
            className="relative"
            initial={{ scale: 0.3, rotate: -16, y: 30, opacity: 0 }}
            animate={{ scale: 1, rotate: 0, y: 0, opacity: 1 }}
            transition={{
              type: "spring",
              stiffness: 220,
              damping: 17,
              delay: BEAT.logo,
              opacity: { duration: 0.25, delay: BEAT.logo },
            }}
          >
            {/* One heartbeat, and a glint across the tile. */}
            <motion.div
              className="relative overflow-hidden rounded-2xl shadow-[0_24px_60px_-18px_hsl(350_85%_60%/0.75)]"
              animate={{ scale: [1, 1.09, 0.98, 1.04, 1] }}
              transition={{ delay: BEAT.heartbeat, duration: 0.8, ease: "easeInOut" }}
            >
              <LogoMark className="h-24 w-24" />
              <motion.span
                aria-hidden
                className="absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/40 to-transparent"
                initial={{ x: "-120%", skewX: -20 }}
                animate={{ x: "260%" }}
                transition={{ delay: BEAT.heartbeat + 0.1, duration: 0.9, ease: [0.4, 0, 0.2, 1] }}
              />
            </motion.div>
          </motion.div>
        </div>

        <h1 className="mt-9 font-display text-[2.4rem] leading-[1.08] tracking-tight">
          <span className="sr-only">{name ? `You're all set, ${name}.` : "You're all set."}</span>
          <RevealText
            text={name ? "You're all set," : "You're all set."}
            delay={BEAT.title}
            decorative
          />
          {name && (
            <RevealText
              text={`${name}.`}
              delay={BEAT.name}
              wordClassName="text-gold-gradient italic"
              decorative
            />
          )}
        </h1>
        <motion.p
          className="mt-3 text-[0.95rem] text-white/65"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: BEAT.subtitle, duration: 0.6, ease: EASE_OUT_QUINT }}
        >
          Your campus is waiting.
        </motion.p>
      </div>

      <motion.div
        className="absolute inset-x-0 bottom-0 z-20 flex flex-col items-center gap-2 pb-[max(2.25rem,env(safe-area-inset-bottom))]"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: BEAT.hint, duration: 0.5 }}
      >
        <span aria-hidden className="h-[3px] w-28 overflow-hidden rounded-full bg-white/15">
          <motion.span
            className="block h-full w-full origin-left rounded-full"
            style={{ background: `linear-gradient(90deg, ${GOLD}, ${ROSE})` }}
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{
              delay: BEAT.hint,
              duration: AUTO_CONTINUE_MS.normal / 1000 - BEAT.hint,
              ease: "linear",
            }}
          />
        </span>
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            finish();
          }}
          className="min-h-11 rounded-full px-5 text-[0.68rem] font-semibold uppercase tracking-[0.22em] text-white/50 transition-colors hover:text-white/80"
        >
          Tap to continue
        </button>
      </motion.div>
    </motion.div>
  );
}
