import { useReducedMotion } from "framer-motion";
import { useId, type CSSProperties, type ReactNode } from "react";
import { GAME_MARKS } from "@/components/duo/games/marks";
import { GAME_TILT } from "@/components/duo/games/tilt";
import { ACTIVITIES } from "@/config/activities";
import { GAME_GROUPS, type GameGroup } from "@/config/games";
import { cn } from "@/lib/utils";
import { Tape } from "../components/Paper";
import { Reveal } from "../components/Reveal";
import { ANCHOR, CONTAINER, FIELD, SECTION_Y, TYPE } from "../tokens";

/** A Duo home's sections, top to bottom, as the app lays them out. Nobody's name, nobody's face. */
const HOME: readonly { name: string; line: string }[] = [
  { name: "Your move", line: "Only when something's waiting for you." },
  { name: "Play", line: "Tonight's pick, and every game." },
  { name: "Hang out", line: "Music, a film, a plan to meet." },
  { name: "Talk", line: "Your conversation." },
  { name: "Kept", line: "What you've done together." },
];

/*
 * The games on show, straight from the app's own catalogue, so a game added
 * there turns up here. After dark is named only as a shelf with its rule, never
 * game by game, and a group with nothing in it yet isn't shown.
 */
const SHELVES = GAME_GROUPS.filter((group) => group.id !== "afterDark" && group.kinds.length > 0);

/** Settles into place once as it scrolls in; with reduced motion it's simply there. */
function Settle({ reduce, delay, className, children }: { reduce: boolean; delay?: number; className?: string; children: ReactNode }) {
  if (reduce) return <div className={className}>{children}</div>;
  return (
    <Reveal y={16} delay={delay} className={className}>
      {children}
    </Reveal>
  );
}

/** A Duo home drawn on one sheet: its real sections, as short ruled lines. */
function HomeSheet() {
  return (
    <div className="on-paper relative mx-auto w-full max-w-88 -rotate-[1.2deg] rounded-[1.1rem] bg-paper pb-2 pt-6 text-ink card-shadow lg:mx-0">
      <Tape />
      {/* The notebook's pink margin. */}
      <span aria-hidden className="absolute inset-y-0 left-8 w-px bg-primary-ink/35" />
      <ol aria-label="A Duo, top to bottom" className="pl-12 pr-5">
        {HOME.map((row) => (
          <li key={row.name} className="border-b border-border py-3.5 last:border-b-0">
            <span className="block font-shout text-[1.55rem] leading-none text-gold-ink">{row.name}</span>
            <span className="mt-1.5 block text-[1rem] font-medium leading-snug text-muted-foreground">{row.line}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** One shelf of games: each drawn as it looks mid-play, with its name under it. */
function Shelf({ group }: { group: GameGroup }) {
  const headId = useId();
  return (
    <div>
      <h3 id={headId} className="font-shout text-[1.7rem] leading-none text-gold-ink">
        {group.title}
      </h3>
      <ul aria-labelledby={headId} className="mt-5 grid grid-cols-3 gap-x-3 gap-y-6 sm:grid-cols-5 sm:gap-x-4">
        {group.kinds.map((kind) => {
          const Mark = GAME_MARKS[kind];
          return (
            <li key={kind} className="flex min-w-0 flex-col items-center gap-2.5 text-center">
              {/* No title: the drawing is decoration, and the name under it is what's read. */}
              <span
                className="block h-14 w-14 shrink-0 rotate-(--tilt) overflow-hidden rounded-[5px] soft-shadow"
                style={{ "--tilt": `${GAME_TILT[kind]}deg` } as CSSProperties}
              >
                <Mark className="block h-full w-full" />
              </span>
              <span className="max-w-full text-[0.95rem] font-semibold leading-tight wrap-break-word">
                {ACTIVITIES[kind].title}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** What a match gets you: a Duo's home on paper, and every game in it. */
export function Rooms() {
  const f = FIELD.wine;
  const reduce = useReducedMotion() === true;
  return (
    <section id="duo" aria-labelledby="duo-title" className={cn(f.bg, SECTION_Y, ANCHOR, "overflow-hidden")}>
      <div className={CONTAINER}>
        <div className="max-w-184">
          <h2 id="duo-title" className={TYPE.h2}>
            A match shouldn't end at “hey”.
          </h2>
          <p className={cn(TYPE.lead, f.muted, "mt-5")}>
            A Duo is the private space you get with every match. Nobody else can see inside. It opens
            on whatever's waiting for you, with a game for tonight and every other one a tap away, so
            the first conversation takes care of itself.
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-14 sm:mt-16 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:items-start lg:gap-20">
          <Settle reduce={reduce} className="pt-3">
            <HomeSheet />
          </Settle>

          <Settle reduce={reduce} delay={0.1}>
            <div className="flex flex-col gap-12">
              {SHELVES.map((group) => (
                <Shelf key={group.id} group={group} />
              ))}
            </div>
            <p className={cn(TYPE.body, f.muted, "mt-12 max-w-[34em]")}>
              <span className="font-semibold text-foreground">After dark:</span> a few more, for later,
              only once you've both switched it on. Either of you can switch it off.
            </p>
          </Settle>
        </div>

        <p className={cn(TYPE.meta, f.muted, "mt-14 max-w-2xl")}>
          Music and films inside a Duo are a made-up demo catalogue for now, shared between the two
          of you. Nothing is streamed or licensed.
        </p>
      </div>
    </section>
  );
}
