import { motion, useReducedMotion } from "framer-motion";
import { useId, useState, type ReactNode } from "react";
import { GameShell } from "@/components/duo/games/GameShell";
import { ACTIVITIES } from "@/config/activities";
import { useNarrowerThanText } from "@/hooks/useNarrowerThanText";
import { TEXT_MAX, TURNS, canSend, todState } from "@/lib/games/truth";
import { INK } from "@/lib/motion";
import { cn } from "@/lib/utils";
import type { TodTurn, TruthOrDareRun } from "@/types";
import { useLeave, useOneAtATime, useTalk } from "./gameHooks";
import { GameFinish, PILL, Problem, RunOpening, WRAP_WORDS } from "./gameParts";
import type { ActivityScreenProps } from "./types";
import { useRun } from "./useRun";

const KIND = "truth_or_dare";
/** The counter shows once an answer is nearly full. */
const COUNT_FROM = 180;

/** What the other person did last, for the live region: never a dare's words, only theirs. */
function said(turn: TodTurn | undefined, name: string): string {
  if (!turn || turn.by !== "them" || turn.outcome === null) return "";
  if (turn.outcome === "answered") return `${name} answered: ${turn.text ?? ""}`;
  if (turn.outcome === "done") return `${name} did the dare.`;
  return `${name} skipped that one.`;
}

/**
 * Truth or Dare (After dark): three turns each. On your turn, pick a chit; the
 * server draws the card. Answer a truth (3 to 200 characters) or do the dare
 * here in the app; skip any card, always, at the same size as the other
 * choice. Nothing counts skips.
 */
export function TruthOrDare({ duo, partner, presence, onClose, onTalk, unseen }: ActivityScreenProps) {
  const info = ACTIVITIES[KIND];
  const reduce = useReducedMotion() === true;
  const { run, error, limit, busy, answer, end, restart } = useRun(duo, KIND, { unseen });
  const talk = useTalk(duo.id, onTalk);
  const leave = useLeave(end, onClose);
  // A second tap before the screen redraws must not send twice.
  const once = useOneAtATime();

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

  const last = run.turns.at(-1);
  const announce = (
    <p className="sr-only" aria-live="polite">
      {said(last, partner.name)}
    </p>
  );

  if (run.ended) {
    return shell(
      <div className="flex flex-1 flex-col">
        {announce}
        <GameFinish
          finish={null}
          runId={run.id}
          at={run.completedAt ?? run.updatedAt}
          error={error}
          reduce={reduce}
          onAgain={restart}
          onTalk={() => talk(null)}
          onDone={onClose}
        />
      </div>,
    );
  }

  const state = todState(run);
  if (state.phase === "finished") {
    // Turn 6 is always the other person's: their reply ends the game, and this is where it's read.
    const final = last?.by === "them" && last.outcome !== null ? last : undefined;
    return shell(
      <div className="flex flex-1 flex-col">
        {announce}
        <GameFinish
          finish={{ heading: "Six turns, all in.", stubTitle: "Six turns", stubLine: "All in" }}
          runId={run.id}
          at={run.completedAt ?? run.updatedAt}
          error={error}
          reduce={reduce}
          onAgain={restart}
          onTalk={() => talk(null)}
          onDone={onClose}
        >
          {final && (
            <div className="mx-5">
              <TheirTurn turn={final} name={partner.name} />
            </div>
          )}
        </GameFinish>
      </div>,
    );
  }

  const whose = state.phase === "waiting" ? `${partner.name}'s` : "yours";
  const progress = (
    <p className="mt-1 text-center text-[0.84rem] font-semibold text-muted-foreground">
      {`Turn ${state.turnNumber} of ${TURNS} · ${whose}`}
    </p>
  );

  // Their last turn, shown on yours: a truth's answer is the other person's to read.
  const theirs = state.phase !== "waiting" && last?.by === "them" && last.outcome !== null ? last : undefined;

  return shell(
    <div className="flex flex-1 flex-col px-5 pb-4">
      {announce}
      {progress}
      {theirs && <TheirTurn turn={theirs} name={partner.name} />}
      {state.phase === "pick" && (
        <Pick
          busy={busy}
          onPick={(choice) =>
            once(() => answer(`t${state.turnNumber}-pick`, { type: "tod_pick", choice }))
          }
        />
      )}
      {state.phase === "reply" && state.current && (
        <Reply
          key={state.turnNumber}
          turn={state.current}
          reduce={reduce}
          busy={busy}
          onReply={(outcome, text) =>
            once(() =>
              answer(`t${state.turnNumber}`, {
                type: "tod_reply",
                outcome,
                ...(text === undefined ? {} : { text }),
              }),
            )
          }
        />
      )}
      {state.phase === "waiting" && <Waiting run={run} current={state.current} name={partner.name} reduce={reduce} />}
      <div className="mt-auto pt-4">
        <Problem error={error} />
      </div>
    </div>,
    leave,
  );
}

/** The other person's last turn: their card, and what they did with it. */
function TheirTurn({ turn, name }: { turn: TodTurn; name: string }) {
  const what =
    turn.outcome === "answered" ? `${name} answered:` : turn.outcome === "done" ? `${name} did the dare.` : `${name} skipped that one.`;
  return (
    <div className="mt-4 border-l-[3px] border-muted-foreground px-3.5 py-2">
      <span className={cn("block text-xs text-muted-foreground", WRAP_WORDS)}>{turn.card}</span>
      <p className={cn("mt-0.5", turn.outcome === "answered" ? "text-xs text-muted-foreground" : "font-semibold")}>{what}</p>
      {turn.outcome === "answered" && <p className={cn("font-semibold", WRAP_WORDS)}>{turn.text}</p>}
    </div>
  );
}

/**
 * Side by side while "Truth" (7.6rem of display type) fits on its half of the
 * row: about 20rem of text as drawn. Past that (Android's 130% text and up, a
 * small phone) the chits stack, so the word never runs off its card.
 */
const CHITS_SIDE_BY_SIDE_REM = 20;

function Pick({ busy, onPick }: { busy: boolean; onPick: (choice: "truth" | "dare") => void }) {
  const row = useNarrowerThanText<HTMLDivElement>(CHITS_SIDE_BY_SIDE_REM);
  return (
    <>
      <h1 className="mt-5 text-center font-title text-[1.3rem] leading-tight">Truth or dare?</h1>
      <div
        ref={row.ref}
        data-narrow={row.narrow || undefined}
        className={cn("mt-6 grid gap-4", row.narrow ? "grid-cols-1 gap-5" : "grid-cols-2")}
      >
        <button
          type="button"
          disabled={busy}
          onClick={() => onPick("truth")}
          className="on-paper flex min-h-[9.5rem] -rotate-3 flex-col items-center justify-center gap-2 rounded-[4px] bg-paper px-3 py-4 text-ink card-shadow tap"
        >
          <span className="font-display text-[2.4rem] leading-none text-primary-ink">Truth</span>
          <span className="text-[0.8125rem] font-semibold text-muted-foreground">Answer in a few words</span>
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => onPick("dare")}
          className="flex min-h-[9.5rem] rotate-[2.5deg] flex-col items-center justify-center gap-2 rounded-[4px] bg-gold px-3 py-4 text-ink card-shadow tap"
        >
          <span className="font-display text-[2.4rem] leading-none">Dare</span>
          <span className="text-[0.8125rem] font-semibold text-ink/80">Do it here, in the app</span>
        </button>
      </div>
      <p className="mt-6 text-center text-sm text-muted-foreground">Any card can be skipped. Nobody keeps count.</p>
    </>
  );
}

/** The card as it's drawn: a ruled index card, truth in rani, dare in marigold. */
function Card({ turn, reduce }: { turn: TodTurn; reduce: boolean }) {
  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={INK}
      className="on-paper mt-5 -rotate-1 rounded-md bg-paper px-[1.1rem] pb-4 pt-[1.1rem] text-ink card-shadow"
    >
      <span
        className={cn(
          "block font-shout text-[1.05rem] uppercase tracking-[0.02em]",
          turn.choice === "truth" ? "text-primary-ink" : "text-gold-ink",
        )}
      >
        {turn.choice === "truth" ? "Truth" : "Dare"}
      </span>
      <p className={cn("mt-1.5 text-[1.08rem] font-semibold leading-[1.6]", WRAP_WORDS)}>{turn.card}</p>
      {turn.outcome === "done" && (
        <span className="mt-2 inline-block -rotate-3 rounded border-2 border-muted-foreground px-1.5 font-shout uppercase text-muted-foreground">
          Done
        </span>
      )}
    </motion.div>
  );
}

function Reply({
  turn,
  reduce,
  busy,
  onReply,
}: {
  turn: TodTurn;
  reduce: boolean;
  busy: boolean;
  onReply: (outcome: "answered" | "done" | "skipped", text?: string) => void;
}) {
  const [text, setText] = useState("");
  const field = useId();
  const truth = turn.choice === "truth";
  return (
    <>
      <Card turn={turn} reduce={reduce} />
      {truth && (
        <>
          <label htmlFor={field} className="sr-only">
            Your answer
          </label>
          <textarea
            id={field}
            value={text}
            maxLength={TEXT_MAX}
            rows={4}
            onChange={(event) => setText(event.target.value)}
            placeholder="Write your answer…"
            className="mt-5 w-full resize-none rounded-2xl bg-card px-4 py-3 text-[0.97rem] ring-[1.5px] ring-inset ring-border placeholder:text-muted-foreground"
          />
          {text.length >= COUNT_FROM && (
            <p className="mt-1.5 text-right text-xs text-muted-foreground">{`${text.length} / ${TEXT_MAX}`}</p>
          )}
        </>
      )}
      {/* Skip is the same size as the other choice, always. */}
      <div className="mt-5 grid grid-cols-2 gap-2.5">
        <button
          type="button"
          disabled={busy}
          onClick={() => onReply("skipped")}
          className={cn(PILL, "ring-[1.5px] ring-inset ring-border")}
        >
          Skip
        </button>
        {truth ? (
          <button
            type="button"
            disabled={busy || !canSend(text)}
            onClick={() => onReply("answered", text.trim())}
            className={cn(PILL, "bg-primary text-ink tap disabled:opacity-45")}
          >
            Send
          </button>
        ) : (
          <button type="button" disabled={busy} onClick={() => onReply("done")} className={cn(PILL, "bg-primary text-ink tap")}>
            Done
          </button>
        )}
      </div>
    </>
  );
}

function Waiting({
  run,
  current,
  name,
  reduce,
}: {
  run: TruthOrDareRun;
  current: TodTurn | null;
  name: string;
  reduce: boolean;
}) {
  const previous = run.turns.filter((turn) => turn.outcome !== null).at(-1);
  return (
    <>
      {current ? <Card turn={current} reduce={reduce} /> : null}
      {!current && previous?.by === "me" && previous.outcome === "answered" && (
        <div className="mt-7 border-l-[3px] border-primary px-3.5 py-2.5">
          <span className="block text-xs text-muted-foreground">You answered</span>
          <p className={WRAP_WORDS}>{previous.text}</p>
        </div>
      )}
      <p className="mt-6 text-center text-muted-foreground">
        <span className="font-semibold text-foreground">
          {current ? `${name} is on a ${current.choice}…` : `${name} is choosing…`}
        </span>
      </p>
    </>
  );
}
