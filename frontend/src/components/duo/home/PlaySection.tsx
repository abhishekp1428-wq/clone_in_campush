import { type Ref, useRef } from "react";
import { ACTIVITIES } from "@/config/activities";
import { gameState, PLAYS } from "@/lib/games/catalogue";
import { lastResultLine, playedLine } from "@/lib/games/results";
import { cn } from "@/lib/utils";
import type { ActivityKind, Duo } from "@/types";
import { GAME_MARKS } from "../games/marks";
import { SectionHead, TEXT_ACTION } from "./SectionHead";

/** Each sheet in the rail sits a little differently on the board. */
const TILTS = [-2, 1.5, -1, 2] as const;

/** Under a game in the rail: whose turn it is, how it went last time, or how it's played. */
function gameLine(duo: Duo, kind: ActivityKind, partnerName: string): { text: string; turn: boolean } {
  const state = gameState(duo, kind, partnerName);
  if (state.tone === "turn") return { text: state.label, turn: true };
  if (state.tone === "theirs") return { text: state.label, turn: false };
  const played = duo.games[kind]?.played ?? 0;
  if (played > 0) {
    return { text: lastResultLine(kind, duo.games[kind]?.last ?? null, partnerName) ?? playedLine(played), turn: false };
  }
  const plays = PLAYS[ACTIVITIES[kind].plays];
  return { text: plays.charAt(0).toUpperCase() + plays.slice(1), turn: false };
}

interface PlaySectionProps {
  duo: Duo;
  partnerName: string;
  /** Tonight's page: one game, and the plain reason for it. */
  tonight: { kind: ActivityKind; reason: string };
  /** The next few games along the rail. */
  rail: readonly ActivityKind[];
  /** How many games there are in all. */
  total: number;
  /** Nothing done in this Duo yet: "Start with a game". */
  fresh: boolean;
  onPlay: (kind: ActivityKind, from: HTMLElement | null) => void;
  onAllGames: (from: HTMLElement | null) => void;
  /** The section's heading, to take focus when Your move above it goes. */
  headingRef?: Ref<HTMLHeadingElement>;
}

/** Play: tonight's page, a rail of the next few, and the way to all of them. */
export function PlaySection({
  duo,
  partnerName,
  tonight,
  rail,
  total,
  fresh,
  onPlay,
  onAllGames,
  headingRef,
}: PlaySectionProps) {
  const playRef = useRef<HTMLButtonElement>(null);
  const allRef = useRef<HTMLButtonElement>(null);
  const info = ACTIVITIES[tonight.kind];
  const Mark = GAME_MARKS[tonight.kind];
  return (
    <section>
      <SectionHead
        title={fresh ? "Start with a game" : "Play"}
        headingRef={headingRef}
        action={
          fresh ? undefined : (
            <button
              ref={allRef}
              type="button"
              onClick={() => onAllGames(allRef.current)}
              className={cn(TEXT_ACTION, "text-[0.906rem]")}
            >
              All {total} games
            </button>
          )
        }
      />

      <div className="on-paper mx-3.5 grid rotate-[0.6deg] grid-cols-[104px_minmax(0,1fr)] gap-3.5 rounded-[10px] bg-paper p-3.5 card-shadow">
        <span className="block h-[104px] w-[104px] -rotate-2 overflow-hidden rounded-[4px]">
          <Mark className="block h-full w-full" />
        </span>
        <div className="min-w-0">
          <h3 className="font-display text-[1.4rem] leading-[1.05]">{info.title}</h3>
          <p className="mt-[5px] text-[0.875rem] leading-[1.35] text-muted-foreground">
            {tonight.reason} About {info.length.replace(" ", "\u00a0")}.
          </p>
          <button
            ref={playRef}
            type="button"
            onClick={() => onPlay(tonight.kind, playRef.current)}
            aria-label={`Play ${info.title}`}
            className="mt-2.5 inline-flex min-h-11 items-center justify-center rounded-full bg-primary px-4 font-title text-[0.969rem] text-ink"
          >
            Play
          </button>
        </div>
      </div>

      <ul
        role="list"
        aria-label="More games"
        className="no-scrollbar flex snap-x snap-mandatory scroll-px-5 gap-3.5 overflow-x-auto px-5 pb-2 pt-[18px]"
      >
        {rail.map((kind, i) => (
          <RailGame
            key={kind}
            kind={kind}
            tilt={TILTS[i % TILTS.length] ?? 0}
            line={gameLine(duo, kind, partnerName)}
            onPlay={onPlay}
          />
        ))}
        <li className="flex w-[108px] shrink-0 snap-start">
          <button
            type="button"
            onClick={(event) => onAllGames(event.currentTarget)}
            className="flex flex-col justify-center pl-1.5 text-left"
          >
            <span className="block font-title text-[0.9375rem] leading-[1.2] text-primary-ink">See all {total}</span>
            <span className="mt-0.5 block text-[0.8125rem] leading-[1.3] text-muted-foreground">
              Pick a chit if you can't decide
            </span>
          </button>
        </li>
      </ul>
    </section>
  );
}

function RailGame({
  kind,
  tilt,
  line,
  onPlay,
}: {
  kind: ActivityKind;
  tilt: number;
  line: { text: string; turn: boolean };
  onPlay: (kind: ActivityKind, from: HTMLElement | null) => void;
}) {
  const Mark = GAME_MARKS[kind];
  return (
    <li className="w-[108px] shrink-0 snap-start">
      <button type="button" onClick={(event) => onPlay(kind, event.currentTarget)} className="block w-full text-left">
        <span
          className="block h-[108px] w-[108px] overflow-hidden rounded-md soft-shadow"
          style={{ rotate: `${tilt}deg` }}
        >
          <Mark className="block h-full w-full" />
        </span>
        <span className="mt-2.5 block font-title text-[0.906rem] leading-[1.2]">{ACTIVITIES[kind].title}</span>
        <span className={cn("block text-[0.8125rem]", line.turn ? "font-semibold text-primary-ink" : "text-muted-foreground")}>
          {line.text}
        </span>
      </button>
    </li>
  );
}
