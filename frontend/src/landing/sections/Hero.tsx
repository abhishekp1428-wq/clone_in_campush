import { motion, useMotionValue, useReducedMotion, useScroll, useSpring, useTransform } from "framer-motion";
import { useRef, useState, type PointerEvent } from "react";
import { ROUTES } from "@/app/routes";
import { cn } from "@/lib/utils";
import { CtaLink } from "../components/CtaLink";
import { GetTheApp } from "../components/GetTheApp";
import { Headline } from "../components/Headline";
import { Magnetic } from "../components/Magnetic";
import { CONTAINER, EASE, GRAIN, SPRINGS, SURFACE, TYPE } from "../tokens";
import { HeroFilm } from "./HeroFilm";

/**
 * The phone's resting angle, and how far the pointer can turn it (degrees).
 * The angle is for wide screens with a mouse; on phones it stands straight.
 */
const REST_WIDE = { x: 3, y: -10 };
const REST_FLAT = { x: 0, y: 0 };
const TURN = { x: 6, y: 10 };

const wideWithMouse = () =>
  typeof window !== "undefined" && window.matchMedia("(min-width: 1024px) and (pointer: fine)").matches;

/**
 * The opening.
 *
 * The headline is set as one statement at full width rather than a short line
 * with a coloured word in it, and the campus it is about is named in the
 * sentence instead of in a pill above it — a label that only repeats what the
 * heading already says costs a line and tells you nothing.
 *
 * The phone is large and deliberately overflows its column: the product is a
 * screen, so the screen is the image.
 */
export function Hero() {
  const reduce = useReducedMotion();
  const sectionRef = useRef<HTMLElement>(null);
  const [rest] = useState(() => (wideWithMouse() ? REST_WIDE : REST_FLAT));
  const rotateX = useSpring(useMotionValue(rest.x), SPRINGS.follow);
  const rotateY = useSpring(useMotionValue(rest.y), SPRINGS.follow);
  const { scrollYProgress } = useScroll({ target: sectionRef, offset: ["start start", "end start"] });
  // Leaving the hero, the phone drifts up: depth on scroll.
  const lift = useTransform(scrollYProgress, [0, 1], [0, reduce ? 0 : -110]);

  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    if (reduce || event.pointerType !== "mouse") return;
    const box = event.currentTarget.getBoundingClientRect();
    const px = (event.clientX - box.left) / box.width - 0.5;
    const py = (event.clientY - box.top) / box.height - 0.5;
    rotateY.set(rest.y + px * TURN.y * 2);
    rotateX.set(rest.x - py * TURN.x * 2);
  };
  const onPointerLeave = () => {
    rotateX.set(rest.x);
    rotateY.set(rest.y);
  };

  const s = SURFACE.day;

  return (
    <section
      ref={sectionRef}
      id="top"
      aria-labelledby="hero-title"
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
      className={cn(
        s.bg,
        "relative isolate overflow-hidden pb-20 sm:pb-28 lg:pb-32",
        // Clears the fixed nav, which is itself pushed down by the notch
        // on a phone: without the inset the heading starts under it.
        "pt-[calc(7rem+env(safe-area-inset-top))] sm:pt-[calc(9rem+env(safe-area-inset-top))]",
        "lg:pt-[calc(11rem+env(safe-area-inset-top))]",
      )}
    >
      {/* Late afternoon: warm light low on the left, and a whisper of paper
          grain. It fades out at the bottom so the hero melts into dusk. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 [mask-image:linear-gradient(to_bottom,black_58%,transparent)]"
      >
        <div className="glow absolute -top-56 left-[-14%] h-[52rem] w-[52rem] text-primary/[0.16]" />
        <div className="glow absolute -right-48 top-10 h-[44rem] w-[44rem] text-gold/[0.18]" />
        <div className="absolute inset-0 opacity-[0.08] mix-blend-multiply" style={{ backgroundImage: GRAIN }} />
      </div>

      <div className={cn(CONTAINER, "grid items-center gap-14 lg:grid-cols-[1.08fr_0.92fr] lg:gap-8")}>
        <div>
          <Headline
            as="h1"
            id="hero-title"
            immediate
            delay={0.1}
            text="Meet someone from your campus worth knowing."
            className={cn(TYPE.hero, s.fg)}
          />

          <motion.p
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, ease: EASE, delay: 0.6 }}
            className={cn(TYPE.lead, s.muted, "mt-8 max-w-[44ch]")}
          >
            Everyone here studies where you study. You see what you already have in common before
            you decide — and when it's mutual, you get somewhere to go, not an empty chat.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, ease: EASE, delay: 0.75 }}
            className="mt-10 flex w-full flex-col items-stretch gap-3 sm:w-auto sm:flex-row sm:items-center"
          >
            <Magnetic className="w-full sm:w-auto">
              <CtaLink to={ROUTES.signup} size="lg" className="w-full sm:w-auto">
                Join Campus Crush
              </CtaLink>
            </Magnetic>
            <CtaLink to="#product" tone="ghost" size="lg" arrow={false} className="w-full sm:w-auto">
              See how it works
            </CtaLink>
          </motion.div>

          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.8, delay: 0.95 }}
            className={cn(TYPE.meta, s.muted, "mt-7")}
          >
            Free to join with your college email. 18+.
          </motion.p>
          <GetTheApp className="mt-3" />
        </div>

        <motion.div
          initial={{ opacity: 0, y: 48 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1.1, ease: EASE, delay: 0.3 }}
          className="relative mx-auto w-[min(80vw,22rem)] sm:w-[23rem] lg:w-[26rem] lg:translate-x-6"
          style={{ perspective: 1600 }}
        >
          <motion.div style={{ rotateX, rotateY, y: lift, transformStyle: "preserve-3d" }}>
            <HeroFilm />
          </motion.div>
        </motion.div>
      </div>
    </section>
  );
}
