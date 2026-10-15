import { motion, useMotionValue, useReducedMotion, useScroll, useSpring, useTransform } from "framer-motion";
import { GraduationCap, Sparkles } from "lucide-react";
import { useRef, useState, type PointerEvent } from "react";
import { ROUTES } from "@/app/routes";
import { cn } from "@/lib/utils";
import { CtaLink } from "../components/CtaLink";
import { Headline } from "../components/Headline";
import { Magnetic } from "../components/Magnetic";
import { SHARED_LINES } from "../data";
import { CONTAINER, EASE, GRAIN, SPRINGS, TYPE } from "../tokens";
import { HeroFilm } from "./HeroFilm";

/**
 * The phone's resting angle, and how far the pointer can turn it (degrees).
 * The angle is for wide screens with a mouse; on phones it stands straight.
 */
const REST_WIDE = { x: 4, y: -12 };
const REST_FLAT = { x: 0, y: 0 };
const TURN = { x: 7, y: 12 };

/**
 * Shared-context notes hovering beside the phone, each at its own depth. They
 * overlap the photo and the screen's header — never the card's own words —
 * and the left one clears the headline.
 */
const NOTES = [
  { text: SHARED_LINES[0] ?? "", className: "-right-28 top-[11%]", depth: 110 },
  { text: SHARED_LINES[1] ?? "", className: "-left-32 top-[30%]", depth: 70 },
  { text: SHARED_LINES[2] ?? "", className: "-right-24 top-[38%]", depth: 130 },
].filter((note) => note.text !== "");

const wideWithMouse = () =>
  typeof window !== "undefined" && window.matchMedia("(min-width: 1024px) and (pointer: fine)").matches;

export function Hero() {
  const reduce = useReducedMotion();
  const sectionRef = useRef<HTMLElement>(null);
  const [rest] = useState(() => (wideWithMouse() ? REST_WIDE : REST_FLAT));
  const rotateX = useSpring(useMotionValue(rest.x), SPRINGS.follow);
  const rotateY = useSpring(useMotionValue(rest.y), SPRINGS.follow);
  const { scrollYProgress } = useScroll({ target: sectionRef, offset: ["start start", "end start"] });
  // Leaving the hero, the phone drifts up: depth on scroll.
  const lift = useTransform(scrollYProgress, [0, 1], [0, reduce ? 0 : -80]);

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

  return (
    <section
      ref={sectionRef}
      id="top"
      aria-labelledby="hero-title"
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
      className="relative isolate overflow-hidden pb-8 pt-20 sm:pb-20 sm:pt-32 lg:pb-28 lg:pt-36"
    >
      {/* Atmosphere: warm light and a whisper of paper grain, fading out at the
          bottom so the hero melts into the next section instead of ending. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 [mask-image:linear-gradient(to_bottom,black_62%,transparent)]"
      >
        <div className="glow absolute -top-48 left-[-10%] h-[44rem] w-[44rem] text-primary/[0.18]" />
        <div className="glow absolute -right-40 top-24 h-[36rem] w-[36rem] text-gold/[0.2]" />
        <div className="glow absolute bottom-[-18rem] left-1/3 h-[34rem] w-[34rem] text-plum/[0.12]" />
        <div className="absolute inset-0 opacity-[0.09] mix-blend-multiply" style={{ backgroundImage: GRAIN }} />
      </div>

      <div className={cn(CONTAINER, "grid items-center gap-10 sm:gap-14 lg:grid-cols-[1.25fr_0.75fr] lg:gap-10")}>
        <div className="text-center lg:text-left">
          <motion.p
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, ease: EASE }}
            className="inline-flex items-center gap-2 rounded-full bg-card/80 px-3 py-1 text-[0.72rem] font-semibold text-foreground/80 ring-1 ring-border sm:px-3.5 sm:py-1.5 sm:text-xs"
          >
            <GraduationCap className="h-3.5 w-3.5 text-primary-ink" aria-hidden />
            Made for your campus
          </motion.p>

          <Headline
            as="h1"
            id="hero-title"
            immediate
            delay={0.15}
            text="Meet someone *worth knowing.*"
            className={cn(TYPE.hero, "mt-5 sm:mt-6")}
          />

          <motion.p
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, ease: EASE, delay: 0.55 }}
            className={cn(TYPE.lead, "mx-auto mt-4 sm:mt-6 max-w-[34rem] text-muted-foreground lg:mx-0")}
          >
            A more thoughtful way to meet people from your campus — starting with what you already
            have in common.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, ease: EASE, delay: 0.7 }}
            className="mt-8 sm:mt-9 flex flex-col items-center gap-3 w-full sm:w-auto sm:flex-row sm:justify-center lg:justify-start"
          >
            <Magnetic className="w-full sm:w-auto">
              <CtaLink to={ROUTES.signup} size="lg" className="w-full sm:w-auto">
                Join Campus Crush
              </CtaLink>
            </Magnetic>
            <CtaLink to="#how" tone="ghost" size="lg" arrow={false} className="w-full sm:w-auto">
              See how it works
            </CtaLink>
          </motion.div>

          <motion.ul
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.8, delay: 0.95 }}
            className="mt-7 sm:mt-8 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-[0.78rem] sm:text-[0.8rem] text-muted-foreground lg:justify-start"
          >
            {["Verified campus community", "Shared context", "Real connections"].map((item) => (
              <li key={item} className="flex items-center gap-1.5">
                <span className="h-1 w-1 rounded-full bg-primary" aria-hidden />
                {item}
              </li>
            ))}
          </motion.ul>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 40 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1.1, ease: EASE, delay: 0.35 }}
          className="relative mx-auto w-[min(82vw,19rem)] sm:w-[20rem] lg:w-[21rem]"
          style={{ perspective: 1600 }}
        >
          <motion.div style={{ rotateX, rotateY, y: lift, transformStyle: "preserve-3d" }}>
            <HeroFilm />
            {/* The notes sit in front of the phone, so the tilt gives them parallax. */}
            {NOTES.map((note, i) => (
              <motion.p
                key={note.text}
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.7, ease: EASE, delay: 1.2 + i * 0.25 }}
                className={cn(
                  "absolute hidden max-w-[13rem] items-start gap-2 rounded-2xl bg-card/95 px-3.5 py-2.5 text-[0.8rem] font-medium leading-snug text-foreground card-shadow ring-1 ring-border lg:flex",
                  note.className,
                )}
                style={{ z: note.depth }}
              >
                <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold" aria-hidden />
                {note.text}
              </motion.p>
            ))}
          </motion.div>
        </motion.div>
      </div>
    </section>
  );
}
