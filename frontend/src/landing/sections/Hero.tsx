import { motion, useReducedMotion, useScroll, useTransform } from "framer-motion";
import { Fragment, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { CtaLink } from "../components/CtaLink";
import { GetAppButton } from "../components/GetApp";
import { SwipeDeck } from "../components/SwipeDeck";
import { FIELD, TYPE } from "../tokens";

const HEADLINE = "Meet the people you keep walking past.";

/**
 * "walking past" takes a walk: one step, letter by letter, across the line. The
 * letters are already where they end up, so this never delays the headline.
 */
function Walking({ words }: { words: string }) {
  const reduce = useReducedMotion();
  if (reduce) return <>{words}</>;
  let i = 0;
  return (
    <>
      {words.split(" ").map((word, w) => (
        <Fragment key={word}>
          {w > 0 && " "}
          <span className="inline-block whitespace-nowrap">
            {[...word].map((letter, l) => (
              <span key={l} className="walk-letter" style={{ "--i": i++ } as CSSProperties}>
                {letter}
              </span>
            ))}
          </span>
        </Fragment>
      ))}
    </>
  );
}

/**
 * The rani poster and the live deck. On a wide screen it holds still while the
 * words scroll away, and the next sheet comes over it, pressing it down a little
 * as it goes under.
 */
function Poster() {
  const reduce = useReducedMotion();
  const sheet = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: sheet, offset: ["start start", "start -70%"] });
  const scale = useTransform(scrollYProgress, [0.3, 1], [1, 0.93]);
  const rotate = useTransform(scrollYProgress, [0.3, 1], [0, -2.5]);
  // Only a pinned poster gets pressed: on a phone it scrolls with the page, and it's
  // the moment someone might want to swipe it.
  const [pinned] = useState(() => window.matchMedia("(min-width: 1024px)").matches);

  return (
    <div ref={sheet} className="relative bg-primary px-5 py-10 sm:px-8 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:px-0 lg:py-0">
      <div className="flex items-center justify-center lg:sticky lg:top-16 lg:h-[calc(100svh-4rem)]">
        <motion.div className="w-full" style={reduce || !pinned ? undefined : { scale, rotate }}>
          <SwipeDeck />
        </motion.div>
      </div>
    </div>
  );
}

/**
 * The opening, and the first cut of the page. The words scroll away at the speed
 * of the page with the next sheet right behind them, so a sheet can never cross
 * text; only the picture stays pinned to be covered. `next` is that sheet.
 */
export function Hero({ next }: { next: ReactNode }) {
  return (
    <div
      className="relative grid grid-cols-[minmax(0,1fr)] bg-primary lg:grid-cols-[minmax(0,59%)_minmax(0,41%)]"
    >
      <section
        id="top"
        aria-labelledby="hero-title"
        className={cn(
          FIELD.board.bg,
          "flex flex-col justify-center lg:col-start-1 lg:row-start-1 lg:min-h-[calc(100svh)]",
          "px-5 pb-10 pt-[calc(6rem+env(safe-area-inset-top))] sm:px-8 sm:pb-14 sm:pt-32 lg:py-24 lg:pl-[max(3rem,calc((100vw-84rem)/2+3rem))] lg:pr-14",
        )}
      >
        <h1 id="hero-title" aria-label={HEADLINE} className={cn(TYPE.hero, "max-w-[11em] text-balance")}>
          <span aria-hidden>
            Meet the people you keep <Walking words="walking past." />
          </span>
        </h1>
        <p className={cn(TYPE.lead, FIELD.board.muted, "mt-5 max-w-[32em] sm:mt-7")}>
          The social and dating app for your college, and nobody else's. Find your people, or your
          person, among verified students. And when it's mutual, you get a private space with things
          to do together, not a chat that dies at “hey”.
        </p>
        <div className="mt-6 flex flex-col gap-3 sm:mt-9 sm:flex-row sm:items-center">
          <GetAppButton size="lg" className="w-full sm:w-auto" />
          <CtaLink to="#why" tone="ghost" size="lg" arrow={false} className="hidden sm:inline-flex">
            See how it's different
          </CtaLink>
        </div>
        <p className={cn(TYPE.meta, FIELD.board.muted, "mt-4")}>Free to join with your college email. 18+.</p>
      </section>

      <Poster />

      {next && <div className="relative z-10 lg:col-span-2 lg:col-start-1 lg:row-start-2">{next}</div>}
    </div>
  );
}
