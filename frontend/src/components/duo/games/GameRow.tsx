import { useId, useRef } from "react";
import { ACTIVITIES } from "@/config/activities";
import { useNarrowerThanText } from "@/hooks/useNarrowerThanText";
import { gameState, type GameState } from "@/lib/games/catalogue";
import { lastResultLine, playedLine } from "@/lib/games/results";
import { cn } from "@/lib/utils";
import type { ActivityKind, Duo, DuoPresence } from "@/types";
import { GAME_MARKS } from "./marks";
import { GAME_TILT } from "./tilt";

/** The status on the right says whose move it is in colour: yours in your pen, live in mor. */
const TONES: Readonly<Record<GameState["tone"], string>> = {
  turn: "text-primary-ink",
  live: "text-success",
  new: "text-foreground",
  theirs: "text-muted-foreground",
  plain: "text-muted-foreground",
};

/** Under the name: how often you've played it and how it went, or else what it is. */
function lineOf(duo: Duo, kind: ActivityKind, partnerName: string): string {
  const played = duo.games[kind]?.played ?? 0;
  if (played <= 0) return ACTIVITIES[kind].tagline;
  const last = lastResultLine(kind, duo.games[kind]?.last ?? null, partnerName);
  return last ? `${playedLine(played)} · ${last}` : playedLine(played);
}

interface GameRowProps {
  kind: ActivityKind;
  duo: Duo;
  partnerName: string;
  presence: DuoPresence;
  /** `mark` is the row's drawing, for the lift into the cover. */
  onOpen: (kind: ActivityKind, mark: HTMLElement | null) => void;
}

/** One game on the Games screen: its drawing, its name, a line, and whose move it is. */
export function GameRow({ kind, duo, partnerName, presence, onOpen }: GameRowProps) {
  const mark = useRef<HTMLSpanElement>(null);
  const id = useId();
  const { ref, narrow } = useNarrowerThanText<HTMLLIElement>(17);
  const info = ACTIVITIES[kind];
  const Mark = GAME_MARKS[kind];
  const theyreIn = presence.state === "in_activity" && presence.activity === kind && !presence.reconnecting;
  // The status column is narrow: "Aarushi's turn", not the whole name.
  const firstName = partnerName.trim().split(/\s+/)[0] || partnerName;
  const state: GameState = theyreIn ? { label: "Live", tone: "live" } : gameState(duo, kind, firstName);
  const line = theyreIn ? `${partnerName}'s in it now` : lineOf(duo, kind, partnerName);
  return (
    // With little room (large text on a narrow phone) the status goes under the name:
    // the row's width against its text as drawn, which Android's text size grows.
    <li ref={ref} data-narrow={narrow || undefined} className="group/row border-t border-border last:border-b">
      <button
        type="button"
        aria-label={info.title}
        aria-describedby={`${id}-line ${id}-state`}
        onClick={() => onOpen(kind, mark.current)}
        className="grid min-h-20 w-full grid-cols-[58px_minmax(0,1fr)_auto] items-center gap-x-3.5 gap-y-1 py-2.5 text-left transition-colors active:bg-card group-data-[narrow]/row:grid-cols-[58px_minmax(0,1fr)]"
      >
        {/* The lift measures this square; the drawing's crook sits inside it. */}
        <span ref={mark} className="block h-[58px] w-[58px]">
          <span
            className="block h-full w-full overflow-hidden rounded-[5px] soft-shadow"
            style={{ rotate: `${GAME_TILT[kind]}deg` }}
          >
            <Mark className="block h-full w-full" />
          </span>
        </span>
        <span className="min-w-0">
          <span className="block font-title text-[1.031rem] leading-[1.2]">{info.title}</span>
          <span id={`${id}-line`} className="mt-0.5 block text-[0.844rem] leading-[1.35] text-muted-foreground">
            {line}
          </span>
        </span>
        {/* A long name wraps here rather than squeezing the game's own line. */}
        <span id={`${id}-state`} className={cn(
            "max-w-[6.5rem] text-right text-[0.8125rem] font-bold leading-[1.25] group-data-[narrow]/row:col-start-2 group-data-[narrow]/row:max-w-none group-data-[narrow]/row:text-left",
            TONES[state.tone],
          )}>
          {state.label}
        </span>
      </button>
    </li>
  );
}
