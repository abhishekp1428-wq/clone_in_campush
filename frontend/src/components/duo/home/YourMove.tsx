import { useEffect, useId, useRef } from "react";
import { ACTIVITIES } from "@/config/activities";
import { ROOMS } from "@/config/rooms";
import type { YourMove as Move } from "@/lib/duo";
import { cn } from "@/lib/utils";
import type { ActivityKind, DuoParticipant } from "@/types";
import { GAME_MARKS } from "../games/marks";
import { TEXT_ACTION } from "./SectionHead";

/** A line's one word ("Go", "Join"): 44px each way, as the line has room for it. */
const LINE_ACTION = "min-h-11 min-w-11 shrink-0 justify-center";

/** The one word for doing what's waiting, by kind of move (and, when it's owed, by game). */
const OWED_ACTION: Readonly<Partial<Record<ActivityKind, string>>> = {
  campus_memory: "Write",
  first_hangout: "Pick",
  campus_bingo: "Mark",
  song_swap: "Pick",
};

function actionFor(move: Move): string {
  switch (move.kind) {
    case "invitation":
      return "Join";
    case "turn":
      return "Play";
    case "owed":
      return (move.activity && OWED_ACTION[move.activity]) ?? "Answer";
    case "reveal":
      return "Reveal";
    case "resume":
      return "Continue";
  }
}

/** The drawing for a move: its game's mark, or the mark of the room's own activity. */
function markOf(move: Move): ActivityKind | undefined {
  return move.activity ?? ROOMS[move.room].activities[0];
}

/** "Your turn in **Dots & Boxes**": the game's name stands out of its line. */
function Line({ text, activity }: { text: string; activity: ActivityKind | null }) {
  const title = activity ? ACTIVITIES[activity].title : null;
  const at = title ? text.indexOf(title) : -1;
  if (!title || at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <b className="font-bold">{title}</b>
      {text.slice(at + title.length)}
    </>
  );
}

interface YourMoveProps {
  moves: readonly Move[];
  /** How the viewer's own latest invitation is going, if that's still news. */
  sent: { text: string; joined: boolean } | null;
  partner: DuoParticipant;
  onJoin: (move: Move) => void;
  onNotNow: (move: Move) => void;
  onOpen: (move: Move, from: HTMLElement | null) => void;
  /** Into the room they joined you in. */
  onGo: () => void;
  /** Not now left nothing here to hold focus: the page puts it somewhere next. */
  onFocusAway?: () => void;
}

/**
 * What's waiting for you, only when something is: the most pressing as a note
 * on paper, up to two more as lines. Your own invitation's progress is a line too.
 */
export function YourMove({ moves, sent, partner, onJoin, onNotNow, onOpen, onGo, onFocusAway }: YourMoveProps) {
  const [first, ...rest] = moves;
  const root = useRef<HTMLDivElement>(null);
  // Not now takes the note away, and the pressed button with it, once the
  // answer lands. Focus goes on to what's next here (or, with nothing left,
  // where the page says), not to the top of the page; never if it's moved on.
  const left = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const from = left.current;
    if (!from || from.isConnected) return;
    left.current = null;
    const focused = document.activeElement;
    if (focused !== null && focused !== document.body) return;
    const next = root.current?.querySelector<HTMLElement>("button");
    if (next) next.focus();
    else onFocusAway?.();
  });
  const notNow = (move: Move, button: HTMLElement) => {
    left.current = button;
    onNotNow(move);
  };
  const lines = (rest.length > 0 || sent) && (
    <ul role="list" className="mx-5 mt-3">
      {rest.map((move) => (
        <MoveLine key={`${move.kind}:${move.activity ?? move.room}`} move={move} onOpen={onOpen} />
      ))}
      {sent && (
        <li className="flex min-h-[50px] items-center justify-between gap-2.5 border-t border-border text-[0.9375rem] last:border-b">
          <span role="status" className={sent.joined ? "text-success" : "text-muted-foreground"}>
            {sent.text}
          </span>
          {sent.joined && (
            <button type="button" onClick={onGo} className={cn(TEXT_ACTION, LINE_ACTION)}>
              Go
            </button>
          )}
        </li>
      )}
    </ul>
  );
  if (!first && !lines) return null;
  return (
    <div ref={root} {...(first ? { role: "group", "aria-label": "Your move" } : {})}>
      {first && <Note move={first} partner={partner} onJoin={onJoin} onNotNow={notNow} onOpen={onOpen} />}
      {lines}
    </div>
  );
}

function Note({
  move,
  partner,
  onJoin,
  onNotNow,
  onOpen,
}: {
  move: Move;
  partner: DuoParticipant;
  onJoin: (move: Move) => void;
  onNotNow: (move: Move, button: HTMLElement) => void;
  onOpen: (move: Move, from: HTMLElement | null) => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const kind = markOf(move);
  const Mark = kind ? GAME_MARKS[kind] : null;
  const pill = "inline-flex min-h-[46px] items-center justify-center rounded-full px-5 font-title text-[0.969rem]";
  return (
    <div className="on-paper mx-3.5 mt-[18px] grid -rotate-[0.8deg] grid-cols-[54px_minmax(0,1fr)] gap-3 rounded-lg bg-paper p-3.5 card-shadow">
      <span className="block h-[54px] w-[54px] rotate-3 overflow-hidden rounded-[4px]">
        {Mark && <Mark className="block h-full w-full" />}
      </span>
      <div className="min-w-0">
        <p className="text-[1.03rem] font-semibold leading-[1.3]">{move.title}</p>
        {move.detail && <p className="mt-[3px] text-[0.875rem] text-muted-foreground">{move.detail}</p>}
      </div>
      <div className="col-span-full flex flex-wrap gap-2">
        {move.kind === "invitation" ? (
          <>
            <button type="button" onClick={() => onJoin(move)} className={cn(pill, "bg-primary text-ink")}>
              Join {partner.name}
            </button>
            <button
              type="button"
              onClick={(event) => onNotNow(move, event.currentTarget)}
              className={cn(pill, "text-ink ring-[1.5px] ring-inset ring-border")}
            >
              Not now
            </button>
          </>
        ) : (
          <button
            ref={ref}
            type="button"
            onClick={() => onOpen(move, ref.current)}
            className={cn(pill, "bg-primary text-ink")}
          >
            {actionFor(move)}
          </button>
        )}
      </div>
    </div>
  );
}

function MoveLine({ move, onOpen }: { move: Move; onOpen: (move: Move, from: HTMLElement | null) => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const id = useId();
  return (
    <li className="flex min-h-[50px] items-center justify-between gap-2.5 border-t border-border text-[0.9375rem] last:border-b">
      <span id={id}>
        <Line text={move.title} activity={move.activity} />
      </span>
      <button
        ref={ref}
        type="button"
        onClick={() => onOpen(move, ref.current)}
        aria-describedby={id}
        className={cn(TEXT_ACTION, LINE_ACTION)}
      >
        {actionFor(move)}
      </button>
    </li>
  );
}
