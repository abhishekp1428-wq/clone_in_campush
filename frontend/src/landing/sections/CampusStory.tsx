import {
  motion,
  useReducedMotion,
  useScroll,
  useTransform,
  type MotionValue,
} from "framer-motion";
import { useRef } from "react";
import { PROFILES } from "@/data/profiles";
import { cn } from "@/lib/utils";
import { Face } from "../components/Face";
import { Reveal } from "../components/Reveal";
import { ANCHOR, CONTAINER, EASE, IN_VIEW, SECTION_Y, TYPE } from "../tokens";

const STATEMENT = "Your campus already gives you a reason to connect.";
/** The last words land in the accent: the point of the sentence. */
const ACCENT_FROM = 5;

const PRINCIPLES = [
  { n: "01", title: "Your campus", line: "Everyone here starts with something in common." },
  { n: "02", title: "Shared context", line: "Find people who fit into the same rhythm as you." },
  { n: "03", title: "Something to do", line: "A match becomes more than a message." },
] as const;

/** A word that brightens as the reader scrolls through the sentence. */
function LitWord({
  word,
  range,
  progress,
  accent,
}: {
  word: string;
  range: [number, number];
  progress: MotionValue<number>;
  accent: boolean;
}) {
  const opacity = useTransform(progress, range, [0.14, 1]);
  return (
    <>
      <motion.span style={{ opacity }} className={cn(accent && "italic text-primary")}>
        {word}
      </motion.span>{" "}
    </>
  );
}

// ---------------------------------------------------------------- campus map

const PLACES = ["Programs", "Years", "Clubs", "Cafés", "Sports", "Hostels", "Events", "Interests"];
const PEOPLE = PROFILES.slice(0, 5).map((profile) => profile.photos[0]);

/** A point on a circle around the map's centre, in percent, with its angle. */
function around(index: number, count: number, radius: number, turn = 0) {
  const angle = (index / count) * Math.PI * 2 - Math.PI / 2 + turn;
  return { angle, x: 50 + radius * Math.cos(angle), y: 50 + radius * Math.sin(angle) };
}

/** How far apart two angles are, going the short way round. */
const gap = (a: number, b: number) => {
  const d = Math.abs(a - b) % (Math.PI * 2);
  return Math.min(d, Math.PI * 2 - d);
};

/**
 * One campus as a small universe: the places everyone shares on the outer ring,
 * people inside it, and lines where their worlds already overlap.
 */
function CampusMap() {
  const places = PLACES.map((label, i) => ({ label, ...around(i, PLACES.length, 43) }));
  const people = PEOPLE.map((photo, i) => ({ photo, ...around(i, PEOPLE.length, 25, 0.35) }));
  // Everyone is tied to the two places nearest them — short spokes, not a tangle.
  const links = people.flatMap((person) =>
    [...places]
      .sort((a, b) => gap(a.angle, person.angle) - gap(b.angle, person.angle))
      .slice(0, 2)
      .map((place) => ({ from: person, to: place })),
  );

  return (
    <div className="relative mx-auto aspect-square w-full max-w-[21.5rem] sm:max-w-[28rem] lg:max-w-[30rem]" aria-hidden>
      <div className="absolute inset-[7%] rounded-full border border-dashed border-foreground/10" />
      <div className="absolute inset-[25%] rounded-full bg-[radial-gradient(closest-side,hsl(350_78%_63%/0.1),transparent)]" />
      <motion.svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full" initial="off" whileInView="on" viewport={IN_VIEW}>
        {links.map(({ from, to }, i) => (
          <motion.line
            key={i}
            x1={from.x}
            y1={from.y}
            x2={to.x}
            y2={to.y}
            stroke="hsl(var(--primary))"
            strokeOpacity={0.35}
            strokeWidth={0.35}
            strokeLinecap="round"
            variants={{
              off: { pathLength: 0 },
              on: { pathLength: 1, transition: { duration: 1.2, ease: EASE, delay: 0.4 + i * 0.08 } },
            }}
          />
        ))}
      </motion.svg>

      <div className="absolute left-1/2 top-1/2 flex h-[32%] w-[32%] -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center rounded-full gradient-ink text-center text-white card-shadow sm:h-[30%] sm:w-[30%]">
        <span className="px-2 font-display text-[clamp(0.78rem,2.5vw,1.15rem)] leading-tight">Your Campus</span>
        <span className="mt-0.5 text-[0.55rem] sm:text-[0.62rem] uppercase tracking-[0.16em] text-white/60">One campus</span>
      </div>

      {/* Centring lives on the wrapper: framer's inline transform on the inner
          span would otherwise replace the translate. */}
      {places.map((place, i) => (
        <span
          key={place.label}
          className="absolute -translate-x-1/2 -translate-y-1/2"
          style={{ left: `${place.x}%`, top: `${place.y}%` }}
        >
          <motion.span
            className="block whitespace-nowrap rounded-full bg-card px-2.5 py-1 text-[0.64rem] font-semibold text-foreground/80 ring-1 ring-border sm:px-3 sm:py-1.5 sm:text-[0.78rem]"
            initial={{ opacity: 0, scale: 0.8 }}
            whileInView={{ opacity: 1, scale: 1 }}
            viewport={IN_VIEW}
            transition={{ duration: 0.6, ease: EASE, delay: 0.1 + i * 0.05 }}
          >
            {place.label}
          </motion.span>
        </span>
      ))}

      {people.map((person, i) => (
        <span
          key={i}
          className="absolute -translate-x-1/2 -translate-y-1/2"
          style={{ left: `${person.x}%`, top: `${person.y}%` }}
        >
          <motion.span
            className="block"
            initial={{ opacity: 0, scale: 0.6 }}
            whileInView={{ opacity: 1, scale: 1 }}
            viewport={IN_VIEW}
            transition={{ duration: 0.7, ease: EASE, delay: 0.3 + i * 0.08 }}
          >
            <Face
              src={person.photo}
              px={48}
              className="block h-9 w-9 rounded-full ring-[2.5px] ring-background sm:h-12 sm:w-12 sm:ring-[3px]"
            />
          </motion.span>
        </span>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------- section

export function CampusStory() {
  const reduce = useReducedMotion();
  const statementRef = useRef<HTMLHeadingElement>(null);
  const { scrollYProgress } = useScroll({ target: statementRef, offset: ["start 0.9", "end 0.45"] });
  const words = STATEMENT.split(" ");

  return (
    <section id="why" aria-labelledby="why-title" className={cn(SECTION_Y, ANCHOR, "relative")}>
      <div className={CONTAINER}>
        <Reveal y={12}>
          <p className={cn(TYPE.eyebrow, "text-primary-ink")}>Why Campus Crush</p>
        </Reveal>
        <h2
          ref={statementRef}
          id="why-title"
          className="mt-5 max-w-5xl font-display text-[clamp(2.2rem,6.2vw,4.9rem)] leading-[1.04] tracking-[-0.03em] text-balance"
        >
          {reduce
            ? STATEMENT
            : words.map((word, i) => (
                <LitWord
                  key={i}
                  word={word}
                  progress={scrollYProgress}
                  range={[i / words.length, (i + 1) / words.length]}
                  accent={i >= ACCENT_FROM}
                />
              ))}
        </h2>

        <div className="mt-12 grid items-center gap-12 sm:mt-16 sm:gap-14 lg:mt-20 lg:grid-cols-2 lg:gap-16">
          <ol className="divide-y divide-border border-y border-border">
            {PRINCIPLES.map((principle, i) => (
              <li key={principle.n}>
                <Reveal delay={i * 0.1} className="flex items-baseline gap-4 py-5 sm:gap-6 sm:py-7">
                  {/* A fixed column, so every title starts at the same line. */}
                  <span className="w-12 shrink-0 font-display text-[2.2rem] leading-none text-primary/90 sm:w-14">
                    {principle.n}
                  </span>
                  <span>
                    <span className="block text-lg font-semibold">{principle.title}</span>
                    <span className="mt-1 block text-muted-foreground">{principle.line}</span>
                  </span>
                </Reveal>
              </li>
            ))}
          </ol>
          <CampusMap />
        </div>
      </div>
    </section>
  );
}
