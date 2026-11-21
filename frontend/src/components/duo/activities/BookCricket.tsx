import { motion, useReducedMotion } from "framer-motion";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Book, type OpenedPage } from "@/components/duo/games/boards/Book";
import { GameLoading, GameShell } from "@/components/duo/games/GameShell";
import { ResultStub } from "@/components/duo/games/ResultStub";
import { ACTIVITIES } from "@/config/activities";
import { formatShortDate } from "@/lib/date";
import { ballLine, chaseLine, stampWord } from "@/lib/games/cricket";
import { scoreFor } from "@/lib/games/results";
import { INK_EASE, INK_MS } from "@/lib/motion";
import { cn } from "@/lib/utils";
import type { ActivityKind, BookCricketRun, CricketBall, CricketInnings, Participant } from "@/types";
import { Problem } from "./gameParts";
import type { ActivityScreenProps } from "./types";
import { useRun } from "./useRun";

const KIND = "book_cricket";

type Phase = "play" | "finish" | "ended";

/** Words arrive in one Ink (lib/motion). */
const INK = { duration: INK_MS / 1000, ease: INK_EASE };

/**
 * The legal balls in an innings, as the cover says ("Six balls each"): only
 * to draw the circles still to come. The server ends an innings, not this.
 */
const OVER = 6;

/** The last ball of the game stays on the board this long, its stamp landed, before the finish. */
const HOLD_MS = 1000;

const PILL = "flex min-h-12 w-full items-center justify-center gap-2 rounded-full font-title text-[0.969rem]";

const ENDED = "This game was ended. It won't count.";
const NBSP = " ";

/** Every page opened so far, both innings: each new one turns the page. */
function ballCount(run: BookCricketRun): number {
  return run.innings.reduce((count, innings) => count + innings.balls.length, 0);
}

/** The innings the newest ball was played in; before any ball, the first. */
function latestInnings(run: BookCricketRun): CricketInnings | undefined {
  return [...run.innings].reverse().find((innings) => innings.balls.length > 0) ?? run.innings[0];
}

function inningsOf(run: BookCricketRun, who: Participant): CricketInnings | undefined {
  return run.innings.find((innings) => innings.batter === who);
}

/** The newest ball and whose pen it's in. */
function newestPage(run: BookCricketRun): OpenedPage | null {
  const innings = latestInnings(run);
  const ball = innings?.balls.at(-1);
  return innings && ball ? { ball, pen: innings.batter === "me" ? "mine" : "theirs" } : null;
}

/** "You take it.", "Kavya takes it.", "Nobody takes it." */
function finishHeading(winner: Participant | "draw", partnerName: string): string {
  if (winner === "draw") return "Nobody takes it.";
  return winner === "me" ? "You take it." : `${partnerName} takes it.`;
}

/** The line under the balls: who bats, or what the chase needs, or (at the end) how it went. */
function lineFor(run: BookCricketRun, partnerName: string): string {
  if (run.status === "completed") return run.winner === null ? "" : chaseLine(run, partnerName);
  if (run.target === null && run.batting === "them") return `${partnerName} is batting.`;
  return chaseLine(run, partnerName);
}

/** What's said as the newest ball lands: the ball, then an innings over or a game won. */
function landingSaid(run: BookCricketRun, partnerName: string): string {
  const innings = latestInnings(run);
  const ball = innings?.balls.at(-1);
  if (!innings || !ball) return "";
  const said = ballLine(ball);
  if (run.winner !== null) return `${said} ${finishHeading(run.winner, partnerName)}`;
  if (run.status !== "completed" && innings === run.innings[0] && innings.done) {
    return `${said} ${chaseLine(run, partnerName)}`;
  }
  return said;
}

/**
 * Book Cricket: open the book anywhere and the left page's last digit is the
 * ball. The server opens the page and keeps the score; the screen turns the
 * page for each ball it sees land, in the batter's pen, then stamps it. You
 * bat, then the other person chases (or the other way round).
 */
export function BookCricket({ duo, partner, presence, onClose }: ActivityScreenProps) {
  const info = ACTIVITIES[KIND];
  const reduce = useReducedMotion() === true;
  const { run, error, limit, busy, answer, end, restart } = useRun(duo, KIND);
  const [opened, setOpened] = useState<string | null>(null);
  // The run as it stood when the last page was written: the board shows it
  // while a newer ball's page turns, so nothing gives that ball away early.
  const [landed, setLanded] = useState<BookCricketRun | null>(null);
  // How many balls were in when the last one landed in front of you; null if none has.
  const [liveAt, setLiveAt] = useState<number | null>(null);
  // The last ball has just landed: the board keeps it a moment before the finish.
  const [holding, setHolding] = useState(false);
  // A second tap before the screen redraws must not open the book twice.
  const sending = useRef(false);

  // A run seen for the first time (opening the game, or the next after Play
  // again) is shown as it stands: balls already in don't turn the page.
  if (run && run.id !== opened) {
    setOpened(run.id);
    setLanded(run);
    setLiveAt(null);
    setHolding(false);
  }

  useEffect(() => {
    if (!holding) return;
    const timer = window.setTimeout(() => setHolding(false), HOLD_MS);
    return () => window.clearTimeout(timer);
  }, [holding]);

  const shell = (children: ReactNode, onEnd?: () => void) => (
    <GameShell
      title={info.title}
      kind={KIND}
      partner={partner}
      presence={presence}
      onClose={onClose}
      menu={onEnd ? { onEnd } : undefined}
    >
      {children}
    </GameShell>
  );

  if (!run) {
    return shell(
      error ? (
        <div className="m-auto flex flex-col items-center px-8 text-center">
          <p role="alert">{limit ? limit.title : error}</p>
          {limit?.detail && <p className="mt-1 text-sm text-muted-foreground">{limit.detail}</p>}
          {!limit && (
            <button
              type="button"
              onClick={restart}
              className="mt-4 min-h-11 rounded-full px-5 text-sm font-semibold ring-1 ring-inset ring-border"
            >
              Try again
            </button>
          )}
        </div>
      ) : (
        <GameLoading label="Opening the game…" />
      ),
    );
  }

  // Newer balls than the board shows: the page is turning to the newest.
  const turning = landed !== null && landed.id === run.id && ballCount(run) > ballCount(landed);
  const view = turning && landed ? landed : run;
  const over = view.status === "completed";
  const phase: Phase = !over || holding ? "play" : view.winner === null ? "ended" : "finish";
  const page = newestPage(run);
  const canOpen = phase === "play" && !over && !turning && !busy && view.batting === "me";

  const announcement =
    phase === "ended"
      ? ENDED
      : liveAt !== null && liveAt === ballCount(view)
        ? landingSaid(view, partner.name)
        : "";

  const onLanded = () => {
    setLanded(run);
    setLiveAt(ballCount(run));
    // Without motion there's no stamp to watch land: straight to the finish.
    if (run.status === "completed" && run.winner !== null && !reduce) setHolding(true);
  };

  const openBook = async () => {
    if (!canOpen || sending.current) return;
    sending.current = true;
    // Your balls are numbered on their own: b1, b2… A failed one is sent again
    // under the same number, and the server never opens a second page for it.
    const next = (inningsOf(run, "me")?.balls.length ?? 0) + 1;
    try {
      await answer(`b${next}`, { type: "ball" });
    } finally {
      sending.current = false;
    }
  };

  const leave = async () => {
    if (await end()) onClose();
  };

  const score = {
    mine: inningsOf(view, "me")?.total ?? 0,
    theirs: inningsOf(view, "them")?.total ?? 0,
  };

  return shell(
    <div className="flex flex-1 flex-col">
      {/* Stays mounted through every phase, so each ball is announced as it lands. */}
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
      {phase === "play" ? (
        <>
          <Scorecard run={view} partnerName={partner.name} />
          <Book key={run.id} page={page} flipKey={ballCount(run)} onLanded={onLanded} className="mt-[26px]" />
          <BallsRow innings={latestInnings(view)} partnerName={partner.name} />
          <p className="mx-5 mt-3.5 min-h-[2.625rem] text-balance text-center text-[0.906rem] text-muted-foreground">
            {lineFor(view, partner.name)}
          </p>
          <div className="mt-auto px-4 pt-6">
            <Problem error={error} />
            <button
              type="button"
              onClick={openBook}
              disabled={!canOpen}
              className={cn(PILL, "bg-primary text-ink tap disabled:opacity-45")}
            >
              Open the book
            </button>
          </div>
        </>
      ) : (
        <Finish
          kind={KIND}
          winner={view.winner}
          score={score}
          at={view.completedAt ?? view.updatedAt}
          partnerName={partner.name}
          error={error}
          reduce={reduce}
          onAgain={restart}
          onDone={onClose}
          top={<Scorecard run={view} partnerName={partner.name} />}
        >
          <Book key={run.id} page={page} flipKey={ballCount(run)} compact className="mt-4" />
        </Finish>
      )}
    </div>,
    run.status === "completed" ? undefined : leave,
  );
}

/** The paper scorecard: you, then them, then the target once there's a chase. */
function Scorecard({ run, partnerName }: { run: BookCricketRun; partnerName: string }) {
  return (
    <div
      role="group"
      aria-label="Scorecard"
      className={cn(
        "mx-4 mt-1.5 grid overflow-hidden rounded-[0.5rem] bg-paper text-ink soft-shadow",
        "[&>*+*]:border-l-[1.5px] [&>*+*]:border-dashed [&>*+*]:border-border",
        run.target === null ? "grid-cols-2" : "grid-cols-[1fr_1fr_auto]",
      )}
    >
      <Side who="You" innings={inningsOf(run, "me")} batting={run.batting === "me"} mine />
      <Side who={partnerName} innings={inningsOf(run, "them")} batting={run.batting === "them"} mine={false} />
      {run.target !== null && (
        <div className="px-3.5 py-2.5">
          <span className="block font-title text-[0.8125rem] text-muted-foreground">Target</span>
          <span className="font-shout text-[2.1rem] leading-none">{run.target}</span>
        </div>
      )}
    </div>
  );
}

function Side({
  who,
  innings,
  batting,
  mine,
}: {
  who: string;
  innings: CricketInnings | undefined;
  batting: boolean;
  mine: boolean;
}) {
  const balls = innings?.legalBalls ?? 0;
  return (
    <div className="min-w-0 px-3.5 py-2.5">
      <span className="block truncate font-title text-[0.8125rem] text-muted-foreground">
        {batting ? `${who} · batting` : who}
      </span>
      <span className={cn("font-shout text-[2.1rem] leading-none", mine && "text-primary-ink")}>
        {innings ? innings.total : "–"}
        <span className="ml-1 font-body text-[0.8125rem] font-semibold text-muted-foreground [font-stretch:100%]">
          {innings ? `${balls} ${balls === 1 ? "ball" : "balls"}` : "bats next"}
        </span>
      </span>
    </div>
  );
}

/** The innings on the book, ball by ball: legal balls as circles, no-balls as small chips, OUT dark. */
function BallsRow({ innings, partnerName }: { innings: CricketInnings | undefined; partnerName: string }) {
  if (!innings) return null;
  const mine = innings.batter === "me";
  const toCome = innings.done ? 0 : Math.max(OVER - innings.legalBalls, 0);
  return (
    <ol
      aria-label={mine ? "Your innings" : `${partnerName}'s innings`}
      className="mx-4 mt-6 flex flex-wrap items-center justify-center gap-2"
    >
      {innings.balls.map((ball, index) => (
        <BallMark key={index} ball={ball} mine={mine} />
      ))}
      {Array.from({ length: toCome }, (_, index) => (
        <li key={`to-come-${index}`} aria-hidden className="h-9 w-9 rounded-full ring-[1.5px] ring-inset ring-border" />
      ))}
    </ol>
  );
}

const ROUND = "grid place-items-center rounded-full font-shout";

/** One ball as the server scored it. */
function BallMark({ ball, mine }: { ball: CricketBall; mine: boolean }) {
  if (ball.result === "noBall") {
    return (
      <li className={cn(ROUND, "h-[30px] bg-muted px-2.5 text-[0.75rem] text-foreground")}>
        <span aria-hidden>nb</span>
        <span className="sr-only">No ball</span>
      </li>
    );
  }
  if (ball.result === "out") {
    return (
      <li className={cn(ROUND, "h-9 w-9 bg-ink text-[0.75rem] text-foreground ring-[1.5px] ring-inset ring-foreground")}>
        <span aria-hidden>{stampWord(ball)}</span>
        <span className="sr-only">Out</span>
      </li>
    );
  }
  return (
    <li className={cn(ROUND, "h-9 w-9 bg-paper text-[0.9375rem]", mine ? "text-primary-ink" : "text-ink")}>
      <span aria-hidden>{ball.runs}</span>
      <span className="sr-only">{`${ball.runs} runs`}</span>
    </li>
  );
}

interface FinishProps {
  kind: ActivityKind;
  /** The server's result; null for a game that was ended early. */
  winner: Participant | "draw" | null;
  /** The runs, the viewer's first. */
  score: { mine: number; theirs: number };
  /** When it finished (epoch ms), for the stub's day. */
  at: number;
  partnerName: string;
  error: string | null;
  reduce: boolean;
  onAgain: () => void;
  onDone: () => void;
  /** Above the heading: the final scorecard. */
  top?: ReactNode;
  /** Between the heading and the stub: the last page. */
  children?: ReactNode;
}

/**
 * How the game ends: who takes it, the gold stub it leaves (the runs,
 * winner's first, and the day), Play again and Done. A game that was ended
 * early says it won't count, and leaves no stub. The screen keeps its own
 * live region.
 */
function Finish({ kind, winner, score, at, partnerName, error, reduce, onAgain, onDone, top, children }: FinishProps) {
  const actions = (
    <div className="mt-auto px-4 pt-6">
      <Problem error={error} />
      <div className="flex flex-col gap-2">
        <button type="button" onClick={onAgain} className={cn(PILL, "bg-primary text-ink tap")}>
          Play again
        </button>
        <button
          type="button"
          onClick={onDone}
          className={cn(PILL, "ring-1 ring-inset ring-border transition-colors hover:bg-card")}
        >
          Done
        </button>
      </div>
    </div>
  );

  if (winner === null) {
    return (
      <>
        {/* The screen's live region says it. */}
        <p aria-hidden className="m-auto px-8 text-center">
          {ENDED}
        </p>
        {actions}
      </>
    );
  }

  const heading = finishHeading(winner, partnerName);
  // The day stays in one piece when the stub's line wraps ("21 Nov", never "21 / Nov").
  const day = formatShortDate(at).replace(/ /g, NBSP);
  return (
    <>
      {top}
      <motion.h1
        key={heading}
        initial={reduce ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={INK}
        className="mx-5 mt-[26px] text-balance text-center font-display text-[2.3rem] leading-[1.05]"
      >
        {heading}
      </motion.h1>
      {children}
      <div className="mt-7 flex justify-center px-4">
        <ResultStub
          title={winner === "draw" ? "A draw" : winner === "me" ? "You won" : `${partnerName} won`}
          line={`${ACTIVITIES[kind].title} · ${scoreFor(kind, score, winner)}${NBSP}· ${day}`}
          tone="gold"
        />
      </div>
      {actions}
    </>
  );
}
