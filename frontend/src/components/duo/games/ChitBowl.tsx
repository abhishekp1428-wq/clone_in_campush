import { useReducedMotion } from "framer-motion";
import { useEffect, useId, useRef, useState } from "react";
import { Unfold } from "@/components/motion/Unfold";
import { ACTIVITIES } from "@/config/activities";
import type { ActivityKind } from "@/types";

interface ChitBowlProps {
  /** The games folded into the bowl. */
  kinds: readonly ActivityKind[];
  /** Play the game on the chit. */
  onPick: (kind: ActivityKind) => void;
}

const PILL = "inline-flex min-h-11 items-center justify-center rounded-full px-5 font-title text-[0.969rem]";

/** A fold across a chit, dashed, in ink a shade darker than its paper. */
const FOLD = "hsl(var(--ink) / 0.2)";
/*
 * The bowl is the one thing here that isn't paper: glazed clay, in the
 * approved drawing's plum, with a lighter line where the glaze catches the
 * light (`--clay`, `--glaze`).
 */
const CLAY = "hsl(var(--clay))";
const GLAZE = "hsl(var(--glaze))";

/** The bowl and the chits in it: drawn here, in the app's own paper and pens. */
function Bowl() {
  return (
    <svg viewBox="0 0 220 118" aria-hidden className="block h-full w-full">
      <g transform="rotate(-14 70 40)">
        <rect x="52" y="22" width="40" height="22" rx="2" fill="hsl(var(--paper))" />
        <path d="M52 33h40" stroke={FOLD} strokeDasharray="2 2" />
      </g>
      <g transform="rotate(10 120 30)">
        <rect x="98" y="12" width="40" height="22" rx="2" fill="hsl(var(--desk))" />
        <path d="M98 23h40" stroke={FOLD} strokeDasharray="2 2" />
      </g>
      <g transform="rotate(-4 160 40)">
        <rect x="138" y="26" width="38" height="20" rx="2" fill="hsl(var(--gold))" />
        <path d="M138 36h38" stroke={FOLD} strokeDasharray="2 2" />
      </g>
      <g transform="rotate(24 96 46)">
        <rect x="80" y="34" width="36" height="20" rx="2" fill="hsl(var(--paper))" />
      </g>
      <path d="M18 46h184c0 40-38 66-92 66S18 86 18 46z" fill={CLAY} />
      <path d="M18 46h184" stroke="hsl(var(--primary-ink))" strokeWidth="3" strokeLinecap="round" />
      <path d="M44 66c20 12 112 12 132 0" fill="none" stroke={GLAZE} strokeWidth="2" />
    </svg>
  );
}

/**
 * Can't pick? A bowl of folded chits: tap it and one unfolds with a game on
 * it. Another draws a different one; Play plays it.
 */
export function ChitBowl({ kinds, onPick }: ChitBowlProps) {
  const reduce = useReducedMotion();
  const headingId = useId();
  const drawn = useRef<HTMLDivElement>(null);
  // `draw` counts chits taken, so each one unfolds as it's drawn.
  const [chit, setChit] = useState<{ kind: ActivityKind; draw: number } | null>(null);

  const draw = () => {
    const pool = chit && kinds.length > 1 ? kinds.filter((kind) => kind !== chit.kind) : kinds;
    const kind = pool[Math.min(pool.length - 1, Math.floor(Math.random() * pool.length))];
    if (kind) setChit({ kind, draw: (chit?.draw ?? 0) + 1 });
  };

  // Another takes a new chit, and the button that was pressed goes with the
  // old one: focus moves to the new chit's Another, not back to the page's top.
  const another = useRef<HTMLButtonElement>(null);
  const refocus = useRef(false);

  // A chit drawn near the bottom of the screen comes up into view.
  const draws = chit?.draw ?? 0;
  useEffect(() => {
    if (draws > 0) drawn.current?.scrollIntoView?.({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
    if (!refocus.current) return;
    refocus.current = false;
    const focused = document.activeElement;
    if (focused === null || focused === document.body) another.current?.focus({ preventScroll: true });
  }, [draws, reduce]);

  const info = chit ? ACTIVITIES[chit.kind] : null;
  return (
    <section aria-labelledby={headingId} className="mx-5 mt-[34px] text-center">
      <h2 id={headingId} className="font-display text-[1.6rem] leading-[1.1]">
        Can't pick?
      </h2>
      <p className="mt-1 text-[0.906rem] text-muted-foreground">Take a chit from the bowl.</p>
      <button
        type="button"
        onClick={draw}
        aria-label="Pick a chit at random"
        className="mx-auto mt-3.5 block h-[118px] w-[220px]"
      >
        <Bowl />
      </button>
      <p className="sr-only" aria-live="polite">
        {info ? `The chit says ${info.title}.` : ""}
      </p>
      <div ref={drawn} className="pb-1">
        {chit && info && (
          <Unfold
            key={chit.draw}
            open
            className="on-paper mx-auto mt-3.5 w-[236px] max-w-full rounded-[4px] bg-paper px-3.5 pb-3.5 pt-4 text-center card-shadow"
          >
            <p className="font-display text-[1.5rem] leading-[1.05]">{info.title}</p>
            <p className="mt-1 text-[0.844rem] leading-[1.35] text-muted-foreground">{info.tagline}</p>
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => onPick(chit.kind)}
                aria-label={`Play ${info.title}`}
                className={`${PILL} bg-primary text-ink`}
              >
                Play
              </button>
              {kinds.length > 1 && (
                <button
                  ref={another}
                  type="button"
                  onClick={() => {
                    refocus.current = true;
                    draw();
                  }}
                  className={`${PILL} text-foreground ring-[1.5px] ring-inset ring-border`}
                >
                  Another
                </button>
              )}
            </div>
          </Unfold>
        )}
      </div>
    </section>
  );
}
