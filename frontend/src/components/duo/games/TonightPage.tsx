import { useRef } from "react";
import { ACTIVITIES } from "@/config/activities";
import type { ActivityKind } from "@/types";
import { GAME_MARKS } from "./marks";
import { GAME_TILT } from "./tilt";

interface TonightPageProps {
  kind: ActivityKind;
  /** Why this one, in a plain sentence (`tonightsGame`). */
  reason: string;
  /** `mark` is the page's drawing, for the lift into the cover. */
  onPlay: (kind: ActivityKind, mark: HTMLElement | null) => void;
}

/** One big page for tonight: the game drawn on the desk, its name, why, and Play. */
export function TonightPage({ kind, reason, onPlay }: TonightPageProps) {
  const mark = useRef<HTMLSpanElement>(null);
  const info = ACTIVITIES[kind];
  const Mark = GAME_MARKS[kind];
  return (
    <section
      aria-label="Tonight's game"
      className="on-paper mx-3.5 mt-5 overflow-hidden rounded-[10px] bg-paper card-shadow"
      style={{ rotate: "-0.5deg" }}
    >
      <div className="flex h-[150px] items-center justify-center border-b border-border bg-[hsl(var(--desk))]">
        <span ref={mark} className="block h-[118px] w-[118px]">
          <span
            className="block h-full w-full overflow-hidden rounded-md soft-shadow"
            style={{ rotate: `${GAME_TILT[kind]}deg` }}
          >
            <Mark className="block h-full w-full" />
          </span>
        </span>
      </div>
      {/* Play sits beside the words while there's room, and under them at large text. */}
      <div className="flex flex-wrap items-end gap-x-3 gap-y-2.5 px-3.5 pb-3.5 pt-3">
        <div className="min-w-[min(100%,9rem)] flex-1">
          <h2 className="font-display text-[min(1.55rem,34px)] leading-[1.05]">{info.title}</h2>
          <p className="mt-1 text-[0.875rem] leading-[1.35] text-muted-foreground">
            {reason} About {info.length.replace(" ", "\u00a0")}.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onPlay(kind, mark.current)}
          aria-label={`Play ${info.title}`}
          className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-full bg-primary px-5 font-title text-[0.969rem] text-ink"
        >
          Play
        </button>
      </div>
    </section>
  );
}
