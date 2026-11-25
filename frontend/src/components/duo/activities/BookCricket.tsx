import { useReducedMotion } from "framer-motion";
import { type ReactNode, useEffect, useId, useState } from "react";
import { Book, type OpenedPage } from "@/components/duo/games/boards/Book";
import { GameShell } from "@/components/duo/games/GameShell";
import { ACTIVITIES } from "@/config/activities";
import { BOOK_CRICKET_LEGAL_BALLS } from "@/data/duoActivities";
import { useNarrowerThanText } from "@/hooks/useNarrowerThanText";
import { ballSaid, chaseLine, stampWord } from "@/lib/games/cricket";
import { finishHeading } from "@/lib/games/results";
import { LAST_BALL_HOLD_MS } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { starterFor } from "@/state/duo/activities";
import { scoredFinish } from "@/lib/games/results";
import type { BookCricketRun, CricketBall, CricketInnings, Participant } from "@/types";
import { useLeave, useOneAtATime, useTalk } from "./gameHooks";
import { GAME_ENDED, GameFinish, PILL, Problem, RunOpening } from "./gameParts";
import type { ActivityScreenProps } from "./types";
import { useRun } from "./useRun";

const KIND = "book_cricket";

type Phase = "play" | "finish" | "ended";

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

/** The line under the balls: who bats, or what the chase needs, or (at the end) how it went. */
function lineFor(run: BookCricketRun, partnerName: string): string {
  if (run.status === "completed") return run.ended ? "" : chaseLine(run, partnerName);
  if (run.target === null && run.batting === "them") return `${partnerName} is batting.`;
  return chaseLine(run, partnerName);
}

/**
 * What's said as the page lands: each ball of the innings that came in with
 * this turn (several can, in one), numbered as the scorecard counts them
 * ("Ball 4. Page 146. Six."; a no-ball takes no number: "Page 58. No ball.
 * Total 9."), then an innings over or a game won. `saidUpTo` is how many balls
 * of the game were in at the last landing.
 */
function landingSaid(run: BookCricketRun, partnerName: string, saidUpTo: number): string {
  const innings = latestInnings(run);
  const last = (innings?.balls.length ?? 0) - 1;
  if (!innings || last < 0) return "";
  const earlier = ballCount(run) - innings.balls.length;
  const first = Math.min(Math.max(saidUpTo - earlier, 0), last);
  const said = innings.balls
    .slice(first)
    .map((_, i) => ballSaid(innings, first + i))
    .join(" ");
  if (run.status === "completed") {
    return run.ended || run.winner === null ? said : `${said} ${finishHeading(run.winner, partnerName)}`;
  }
  if (innings === run.innings[0] && innings.done) {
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
export function BookCricket({ duo, partner, presence, onClose, onTalk, unseen }: ActivityScreenProps) {
  const info = ACTIVITIES[KIND];
  const reduce = useReducedMotion() === true;
  const { run, error, limit, busy, answer, end, restart } = useRun(duo, KIND, { unseen });
  const [opened, setOpened] = useState<string | null>(null);
  // The run as it stood when the last page was written: the board shows it
  // while a newer ball's page turns, so nothing gives that ball away early.
  const [landed, setLanded] = useState<BookCricketRun | null>(null);
  // How many balls were in when the last one landed in front of you; null if none has.
  const [liveAt, setLiveAt] = useState<number | null>(null);
  // How many were in at the landing before that: the balls in between are the ones to say.
  const [saidUpTo, setSaidUpTo] = useState(0);
  // The last ball has just landed: the board keeps it a moment before the finish.
  const [holding, setHolding] = useState(false);
  // A second tap before the screen redraws must not open the book twice.
  const once = useOneAtATime();
  const leave = useLeave(end, onClose);
  const talk = useTalk(duo.id, onTalk);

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
    const timer = window.setTimeout(() => setHolding(false), LAST_BALL_HOLD_MS);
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

  if (!run) return shell(<RunOpening error={error} limit={limit} onRetry={restart} />);

  // Newer balls than the board shows: the page is turning to the newest.
  const turning = landed !== null && landed.id === run.id && ballCount(run) > ballCount(landed);
  const view = turning && landed ? landed : run;
  const over = view.status === "completed";
  // Ended or finished is the server's word (`ended`), never a guess from a missing winner.
  const phase: Phase = !over || holding ? "play" : view.ended ? "ended" : "finish";
  const page = newestPage(run);
  const canOpen = phase === "play" && !over && !turning && !busy && view.batting === "me";

  const announcement =
    phase === "ended"
      ? GAME_ENDED
      : liveAt !== null && liveAt === ballCount(view)
        ? landingSaid(view, partner.name, saidUpTo)
        : "";

  const onLanded = () => {
    setSaidUpTo(landed && landed.id === run.id ? ballCount(landed) : 0);
    setLanded(run);
    setLiveAt(ballCount(run));
    // Without motion there's no stamp to watch land: straight to the finish.
    if (run.status === "completed" && !run.ended && !reduce) setHolding(true);
  };

  const openBook = () =>
    once(async () => {
      if (!canOpen) return;
      // Your balls are numbered on their own: b1, b2… A failed one is sent again
      // under the same number, and the server never opens a second page for it.
      const next = (inningsOf(run, "me")?.balls.length ?? 0) + 1;
      await answer(`b${next}`, { type: "ball" });
    });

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
        <GameFinish
          finish={phase === "ended" || view.winner === null ? null : scoredFinish(KIND, view.winner, score, partner.name)}
          runId={run.id}
          at={view.completedAt ?? view.updatedAt}
          error={error}
          reduce={reduce}
          onAgain={restart}
          onTalk={() => talk(starterFor(run, partner.name))}
          onDone={onClose}
          top={<Scorecard run={view} partnerName={partner.name} />}
        >
          <Book key={run.id} page={page} flipKey={ballCount(run)} compact className="mt-4" />
        </GameFinish>
      )}
    </div>,
    run.status === "completed" ? undefined : leave,
  );
}

/**
 * The paper scorecard: you, then them, then the target once there's a chase.
 * Side by side; stacked, one under the other, when the card is too narrow for
 * that (large text), so a name, "· batting" and the target never run together.
 * Its width is measured against its text as drawn, so Android's 200% text
 * stacks it too (useNarrowerThanText).
 */
function Scorecard({ run, partnerName }: { run: BookCricketRun; partnerName: string }) {
  const { ref, narrow } = useNarrowerThanText<HTMLDivElement>(17);
  return (
    <div ref={ref} data-narrow={narrow || undefined} className="group/card mx-4 mt-1.5">
      <div
        role="group"
        aria-label="Scorecard"
        className={cn(
          "grid overflow-hidden rounded-[0.5rem] bg-paper text-ink soft-shadow",
          "[&>*+*]:border-dashed [&>*+*]:border-border",
          "[&>*+*]:border-l-[1.5px] group-data-[narrow]/card:grid-cols-1 group-data-[narrow]/card:[&>*+*]:border-l-0 group-data-[narrow]/card:[&>*+*]:border-t-[1.5px]",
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
      <span className="flex min-w-0 font-title text-[0.8125rem] text-muted-foreground">
        <span className="min-w-0 truncate">{who}</span>
        {batting && <span className="shrink-0 whitespace-pre">{" · batting"}</span>}
      </span>
      {/* A row that wraps: if "6 balls" ever can't sit beside the score, it sits
          just under it, at its own line height rather than the score's. */}
      <span className={cn("flex flex-wrap items-baseline gap-x-1 font-shout text-[2.1rem] leading-none", mine && "text-primary-ink")}>
        {innings ? innings.total : "–"}
        <span className="whitespace-nowrap font-body text-[0.8125rem] font-semibold text-muted-foreground [font-stretch:100%]">
          {innings ? `${balls} ${balls === 1 ? "ball" : "balls"}` : "bats next"}
        </span>
      </span>
    </div>
  );
}

/**
 * The innings on the book, ball by ball, under a caption saying whose it is (the
 * words back the pen's colour): legal balls as circles, no-balls as small
 * chips, OUT dark.
 */
function BallsRow({ innings, partnerName }: { innings: CricketInnings | undefined; partnerName: string }) {
  const caption = useId();
  if (!innings) return null;
  const mine = innings.batter === "me";
  const toCome = innings.done ? 0 : Math.max(BOOK_CRICKET_LEGAL_BALLS - innings.legalBalls, 0);
  return (
    <>
      <p id={caption} className="mx-5 mt-5 text-balance text-center font-title text-[0.8125rem] text-muted-foreground">
        {mine ? "Your innings" : `${partnerName}'s innings`}
      </p>
      <ol aria-labelledby={caption} className="mx-4 mt-2 flex flex-wrap items-center justify-center gap-2">
        {innings.balls.map((ball, index) => (
          <BallMark key={index} ball={ball} mine={mine} />
        ))}
        {Array.from({ length: toCome }, (_, index) => (
          <li key={`to-come-${index}`} aria-hidden className="h-9 w-9 rounded-full ring-[1.5px] ring-inset ring-border" />
        ))}
      </ol>
    </>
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
