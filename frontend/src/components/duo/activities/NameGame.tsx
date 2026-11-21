import { motion, useReducedMotion } from "framer-motion";
import { type FormEvent, type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { GameLoading, GameShell } from "@/components/duo/games/GameShell";
import { ACTIVITIES } from "@/config/activities";
import { NAME_GAME_FIELD_MAX, NAME_GAME_ROUNDS, NAME_GAME_SECONDS } from "@/data/duoActivities";
import {
  FIELD_LABELS,
  NAME_FIELDS,
  type SameAnswer,
  leadLine,
  roundStarter,
  sameAnswer,
  talkLabel,
  totalsAfter,
} from "@/lib/games/npat";
import { finishHeading } from "@/lib/games/results";
import { INK, LIFT } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { useApp } from "@/state/useApp";
import type { NameField, NameFieldResult, NameRound } from "@/types";
import { GAME_ENDED, GameFinish, PILL, Problem } from "./gameParts";
import type { ActivityScreenProps } from "./types";
import { useRun } from "./useRun";

const KIND = "name_place_animal_thing";

/** The time to write a sheet, from the moment the letter shows. */
const TIME_MS = NAME_GAME_SECONDS * 1000;

type Draft = Record<NameField, string>;
const EMPTY: Draft = { name: "", place: "", animal: "", thing: "" };

const TIME_UP = "Time's up. Your sheet is in.";

type Phase = "ready" | "writing" | "reveal" | "sealed" | "allIn" | "finish" | "ended";

/** The letter on a round of paper, a little crooked, in your pen. */
const DISC = "mx-auto grid h-[92px] w-[92px] shrink-0 place-items-center rounded-full bg-paper card-shadow";
const DISC_LETTER = "mt-1.5 font-display text-[3.2rem] leading-none";
const CAPTION = "mt-3 text-center font-title text-[0.8125rem] tabular-nums text-muted-foreground";

/** The label column of every sheet, with the margin line down its right edge. */
const MARGIN = "w-[5.25rem]";
const COLUMNS = "grid grid-cols-[5.25rem_minmax(0,1fr)_minmax(0,1fr)]";

/** Milliseconds left before `deadline`, never below 0 or above the time a sheet gets. */
function msLeft(deadline: number, now: number): number {
  return Math.min(Math.max(deadline - now, 0), TIME_MS);
}

/**
 * Whole seconds left before `deadline`, always read from the clock (never
 * counted in ticks), so a tab that was in the background is right the moment
 * it's back. It looks four times a second, and again as the page comes back
 * into view; the screen redraws only when the second changes.
 */
function useSecondsLeft(deadline: number | null): number {
  const seconds = (now: number) => (deadline === null ? NAME_GAME_SECONDS : Math.ceil(msLeft(deadline, now) / 1000));
  const [left, setLeft] = useState(() => ({ deadline, seconds: seconds(Date.now()) }));
  useEffect(() => {
    if (deadline === null) return;
    const tick = () =>
      setLeft((was) => {
        const now = Math.ceil(msLeft(deadline, Date.now()) / 1000);
        return was.deadline === deadline && was.seconds === now ? was : { deadline, seconds: now };
      });
    tick();
    const timer = window.setInterval(tick, 250);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [deadline]);
  // A new deadline is read straight from the clock until its first tick.
  return left.deadline === deadline ? left.seconds : seconds(Date.now());
}

/**
 * Name Place Animal Thing: three letters. You open each one yourself, and from
 * the moment it shows you have sixty seconds to write a name, a place, an
 * animal and a thing that start with it. Your sheet is sealed until the other
 * person's is in too; then the two go side by side, scored by the server.
 * You can play ahead: sheets that come back while you write wait until you
 * hand yours in.
 */
export function NameGame({ duo, partner, presence, onClose, onTalk }: ActivityScreenProps) {
  const info = ACTIVITIES[KIND];
  const reduce = useReducedMotion() === true;
  const { setStarter } = useApp();
  const { run, error, limit, busy, answer, end, restart } = useRun(duo, KIND);
  const [opened, setOpened] = useState<string | null>(null);
  // Revealed sheets this screen has moved past; the next one is on screen once you're not writing.
  const [seen, setSeen] = useState(0);
  // What was already there when the run was first seen: shown as it stands, never played in.
  const [found, setFound] = useState<{ sheet: number | null; letter: string | null }>({ sheet: null, letter: null });
  // When this phone opened the round: the deadline it measured itself (Ruling 20).
  const [sample, setSample] = useState<{ key: string; deadline: number } | null>(null);
  const [draft, setDraft] = useState<{ key: string | null; values: Draft }>({ key: null, values: EMPTY });
  // The seconds left when a round's clock was first seen, so only the marks it then crosses are said.
  const [clock, setClock] = useState<{ key: string; from: number } | null>(null);
  // The last sheet went in because time ran out.
  const [timeUp, setTimeUp] = useState(false);
  // An open or a sheet on its way: a second tap before the screen redraws sends nothing.
  const sending = useRef(false);
  // Rounds whose open has been sent, and the one the clock has handed in.
  const tried = useRef(new Set<string>());
  const autoFor = useRef<string | null>(null);

  if (run && run.id !== opened) {
    const over = run.status === "completed";
    const writingNow = !over && run.openRound !== null;
    setOpened(run.id);
    setSeen(over || writingNow || run.rounds.length === 0 ? run.rounds.length : run.rounds.length - 1);
    setFound({
      sheet: over || writingNow || run.rounds.length === 0 ? null : run.rounds.length,
      letter: writingNow ? `${run.id}:${run.openRound}` : null,
    });
    setSample(null);
    setTimeUp(false);
  }

  const over = run?.status === "completed";
  const writing = run !== undefined && !over && run.openRound !== null;
  const key = writing ? `${run.id}:${run.openRound}` : null;
  // Measured here when this phone sent the open; otherwise the server's time, clamped to a minute.
  const deadline =
    key === null || !run
      ? null
      : sample?.key === key
        ? sample.deadline
        : run.openedAt === null
          ? null
          : run.openedAt + TIME_MS;
  const seconds = useSecondsLeft(deadline);
  const expired = deadline !== null && seconds === 0;

  if (key !== null && draft.key !== key) setDraft({ key, values: EMPTY });
  if (key !== null && clock?.key !== key) setClock({ key, from: seconds });
  const values = draft.key === key ? draft.values : EMPTY;

  const handIn = async (auto: boolean) => {
    if (!run || key === null || run.openRound === null || sending.current) return;
    if (auto) {
      if (autoFor.current === key) return;
      autoFor.current = key;
    }
    sending.current = true;
    try {
      const next = await answer(`r${run.openRound}`, { type: "names", ...values });
      if (next && auto) setTimeUp(true);
    } finally {
      sending.current = false;
    }
  };

  // At zero the sheet goes in as it is, once; if it couldn't go then (something else on its way), as soon as it can.
  const latestHandIn = useRef(handIn);
  latestHandIn.current = handIn;
  useEffect(() => {
    if (expired) void latestHandIn.current(true);
  }, [expired, key, busy]);

  // The round goes under the letter, not in the header's aside: beside this long a name it would wrap.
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
              className="mt-4 min-h-11 rounded-full px-5 text-sm font-semibold ring-1 ring-border"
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

  const rounds = run.rounds;
  const handedIn = rounds.length + run.sealed.length;
  // The revealed sheet on screen: the first you haven't moved past, but never over your writing.
  const current = !writing && rounds.length > seen ? seen + 1 : null;
  const phase: Phase =
    over && run.winner === null
      ? "ended"
      : writing
        ? "writing"
        : current !== null
          ? "reveal"
          : over
            ? "finish"
            : run.sealed.length > 0
              ? handedIn >= NAME_GAME_ROUNDS
                ? "allIn"
                : "sealed"
              : "ready";

  const shownRound = current === null ? undefined : rounds[current - 1];
  const same = shownRound ? sameAnswer(shownRound) : null;
  const shownTotals = current === null ? run.totals : totalsAfter(run, current);
  const sheetLine = shownRound ? `${leadLine(shownTotals, partner.name)}${same ? ` And you both wrote ${same.answer}.` : ""}` : "";

  const from = clock?.key === key ? clock.from : seconds;
  const clockLine =
    seconds <= 10 && from > 10
      ? "10 seconds left."
      : seconds <= 30 && from > 30
        ? "30 seconds left."
        : `The letter is ${run.openLetter ?? ""}.`;

  const announcement =
    phase === "writing"
      ? clockLine
      : phase === "reveal"
        ? `${timeUp ? `${TIME_UP} ` : ""}${sheetLine}`
        : phase === "sealed" || phase === "allIn"
          ? timeUp
            ? TIME_UP
            : ""
          : phase === "finish" && run.winner !== null
            ? finishHeading(run.winner, partner.name)
            : phase === "ended"
              ? GAME_ENDED
              : "";

  const openNext = async () => {
    const n = handedIn + 1;
    if (over || writing || n > NAME_GAME_ROUNDS || sending.current || busy) return;
    const roundKey = `${run.id}:${n}`;
    // Only a first try measures the deadline: a retry is given the time the server already stored.
    const firstTry = !tried.current.has(roundKey);
    tried.current.add(roundKey);
    const past = current;
    sending.current = true;
    const sent = Date.now();
    try {
      const next = await answer(`r${n}-open`, { type: "open" });
      if (!next) return;
      // The server opened it between sending and hearing back: on this phone's clock, about halfway.
      if (firstTry) setSample({ key: roundKey, deadline: (sent + Date.now()) / 2 + TIME_MS });
      if (past !== null) setSeen((was) => Math.max(was, past));
      setTimeUp(false);
    } finally {
      sending.current = false;
    }
  };

  const moveOn = () => {
    if (current === null) return;
    setSeen(current);
    setTimeUp(false);
  };

  const talk = (round: NameRound) => {
    const starter = roundStarter(round);
    if (starter) setStarter(duo.id, starter);
    onTalk();
  };

  const leave = async () => {
    if (await end()) onClose();
  };

  const nextLetter = (label: string) => (
    <button
      type="button"
      onClick={() => void openNext()}
      disabled={busy}
      className={cn(PILL, "bg-primary text-ink tap disabled:opacity-45")}
    >
      {label}
    </button>
  );

  let body: ReactNode;
  if (phase === "finish" || phase === "ended") {
    body = (
      <GameFinish
        kind={KIND}
        winner={run.winner}
        score={run.totals}
        at={run.completedAt ?? run.updatedAt}
        partnerName={partner.name}
        error={error}
        reduce={reduce}
        onAgain={restart}
        onDone={onClose}
      >
        <Totals totals={run.totals} partnerName={partner.name} />
      </GameFinish>
    );
  } else if (phase === "writing") {
    const submit = (event: FormEvent) => {
      event.preventDefault();
      void handIn(false);
    };
    body = (
      // A new round is a new sheet: the letter lands, the clock starts, the first field takes focus.
      <form key={key} onSubmit={submit} className="flex flex-1 flex-col">
        <motion.h1
          initial={reduce || found.letter === key ? false : { opacity: 0, scale: 0.7, rotate: -18 }}
          animate={{ opacity: 1, scale: 1, rotate: -6 }}
          transition={{ ...LIFT, opacity: INK }}
          className={cn(DISC, "mt-3")}
        >
          <span className="sr-only">The letter is</span>{" "}
          <span className={cn(DISC_LETTER, "text-primary-ink")}>{run.openLetter}</span>
        </motion.h1>
        <p className={CAPTION}>{`Round ${run.openRound} of ${NAME_GAME_ROUNDS}`}</p>
        <TimerBar key={String(deadline)} deadline={deadline} seconds={seconds} reduce={reduce} />
        <NameFields
          letter={run.openLetter ?? ""}
          values={values}
          readOnly={busy}
          onChange={(field, value) =>
            setDraft((was) => ({ key, values: { ...(was.key === key ? was.values : EMPTY), [field]: value } }))
          }
          onDone={() => void handIn(false)}
        />
        <Actions error={error}>
          <button type="submit" disabled={busy} className={cn(PILL, "bg-primary text-ink tap disabled:opacity-45")}>
            Hand it in
          </button>
        </Actions>
      </form>
    );
  } else if (phase === "reveal" && shownRound && current !== null) {
    const another = rounds.length > current;
    body = (
      <>
        <h1 className={cn(DISC, "mt-3")} style={{ rotate: "-6deg" }}>
          <span className="sr-only">{`Round ${current}, the letter`}</span>{" "}
          <span className={cn(DISC_LETTER, "text-primary-ink")}>{shownRound.letter}</span>
        </h1>
        {/* The heading already says which round. */}
        <p aria-hidden className={CAPTION}>{`Round ${current} of ${NAME_GAME_ROUNDS}`}</p>
        <NameSheet
          key={`${run.id}:${current}`}
          round={shownRound}
          same={same}
          partnerName={partner.name}
          calm={reduce || found.sheet === current}
        />
        <Totals totals={shownTotals} partnerName={partner.name} />
        <p className="mx-5 mt-3 text-balance text-center text-[0.969rem]">
          {leadLine(shownTotals, partner.name)}
          {same && (
            <>
              {" And you both wrote "}
              <b className="font-semibold text-gold-ink">{same.answer}</b>.
            </>
          )}
        </p>
        <Actions error={error}>
          {another ? (
            <button type="button" onClick={moveOn} className={cn(PILL, "bg-primary text-ink tap")}>
              {`See round ${current + 1}`}
            </button>
          ) : over ? (
            <button type="button" onClick={moveOn} className={cn(PILL, "bg-primary text-ink tap")}>
              See how it went
            </button>
          ) : handedIn < NAME_GAME_ROUNDS ? (
            nextLetter("Next letter")
          ) : (
            <p className="text-center text-muted-foreground">{`All three in. Waiting for ${partner.name}.`}</p>
          )}
          {same && (
            <button
              type="button"
              onClick={() => talk(shownRound)}
              className={cn(PILL, "ring-1 ring-inset ring-border transition-colors hover:bg-card")}
            >
              {talkLabel(same)}
            </button>
          )}
        </Actions>
      </>
    );
  } else if (phase === "sealed" || phase === "allIn") {
    body = (
      <>
        <p className="m-auto px-8 text-center">
          {phase === "sealed" ? `Sealed. Waiting for ${partner.name}'s sheet.` : `All three in. Waiting for ${partner.name}.`}
        </p>
        <Actions error={error}>{phase === "sealed" && nextLetter("Next letter")}</Actions>
      </>
    );
  } else {
    const n = handedIn + 1;
    body = (
      <>
        <div aria-hidden className={cn(DISC, "mt-10")} style={{ rotate: "-6deg" }}>
          <span className={cn(DISC_LETTER, "text-muted-foreground")}>?</span>
        </div>
        <h1 className="mx-5 mt-7 text-balance text-center font-display text-[2.3rem] leading-[1.05]">
          {`Round ${n} of ${NAME_GAME_ROUNDS}`}
        </h1>
        <p className="mx-5 mt-2 text-center text-[0.969rem] text-muted-foreground">
          Sixty seconds start when you see the letter.
        </p>
        {run.partnerAnswered.includes(n) && (
          <p className="mx-5 mt-1 text-center text-[0.969rem] text-muted-foreground">{`${partner.name}'s sheet is in.`}</p>
        )}
        <Actions error={error}>{nextLetter(n === 1 ? "Show the letter" : "Next letter")}</Actions>
      </>
    );
  }

  return shell(
    <div className="flex flex-1 flex-col">
      {/* Stays mounted through every phase, so the letter, each sheet and the finish are announced as they come. */}
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
      {body}
    </div>,
    over ? undefined : leave,
  );
}

/** The foot of the screen: what went wrong, if anything, over the actions. */
function Actions({ error, children }: { error: string | null; children?: ReactNode }) {
  return (
    <div className="mt-auto px-4 pt-6">
      <Problem error={error} />
      <div className="flex flex-col gap-2.5">{children}</div>
    </div>
  );
}

/**
 * The time left, as a thin mor bar running down to nothing and the seconds
 * beside it. The bar is one linear run from where the clock stands to zero
 * (redrawn from the clock when the page comes back into view); under reduced
 * motion it steps once a second. Screen readers get the time from the screen's
 * live region at 30 and 10 seconds, not from this.
 */
function TimerBar({ deadline, seconds, reduce }: { deadline: number | null; seconds: number; reduce: boolean }) {
  const [drawn, setDrawn] = useState(0);
  useEffect(() => {
    if (reduce) return;
    const redraw = () => {
      if (document.visibilityState === "visible") setDrawn((count) => count + 1);
    };
    document.addEventListener("visibilitychange", redraw);
    return () => document.removeEventListener("visibilitychange", redraw);
  }, [reduce]);
  const left = deadline === null ? TIME_MS : msLeft(deadline, Date.now());
  const bar = "absolute inset-0 origin-left bg-[hsl(var(--mor))]";
  return (
    <div className="mx-5 mt-5 flex items-center gap-3">
      <div aria-hidden className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
        {reduce ? (
          <div data-timer-bar className={bar} style={{ transform: `scaleX(${seconds / NAME_GAME_SECONDS})` }} />
        ) : (
          <motion.div
            key={drawn}
            data-timer-bar
            className={bar}
            initial={{ scaleX: left / TIME_MS }}
            animate={{ scaleX: 0 }}
            transition={{ duration: left / 1000, ease: "linear" }}
          />
        )}
      </div>
      <p role="timer" className="w-9 shrink-0 text-right font-shout text-[1.25rem] leading-none tabular-nums">
        {seconds}
        <span className="sr-only">{seconds === 1 ? " second left" : " seconds left"}</span>
      </p>
    </div>
  );
}

/**
 * Four strips of paper to write on, each with its label in the margin. Enter
 * moves down to the next; on the last it hands the sheet in. The first takes
 * focus as the letter appears.
 */
function NameFields({
  letter,
  values,
  readOnly,
  onChange,
  onDone,
}: {
  /** The round's letter: each empty field shows it, so it's in view with the keyboard up. */
  letter: string;
  values: Draft;
  readOnly: boolean;
  onChange: (field: NameField, value: string) => void;
  onDone: () => void;
}) {
  const id = useId();
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  useEffect(() => {
    inputs.current[0]?.focus();
  }, []);

  const onKey = (index: number) => (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (index < NAME_FIELDS.length - 1) inputs.current[index + 1]?.focus();
    else onDone();
  };

  return (
    <div className="mx-4 mt-5 flex flex-col gap-2.5">
      {NAME_FIELDS.map((field, index) => (
        <div key={field} className="field-paper flex min-h-12 items-stretch rounded-[0.9rem]">
          <label
            htmlFor={`${id}-${field}`}
            className={cn(
              MARGIN,
              "flex shrink-0 items-center border-r-[1.5px] border-primary/45 pl-4 font-title text-[0.875rem] text-muted-foreground",
            )}
          >
            {FIELD_LABELS[field]}
          </label>
          <input
            ref={(element) => {
              inputs.current[index] = element;
            }}
            id={`${id}-${field}`}
            value={values[field]}
            onChange={(event) => onChange(field, event.target.value)}
            onKeyDown={onKey(index)}
            placeholder={`${letter}…`}
            readOnly={readOnly}
            maxLength={NAME_GAME_FIELD_MAX}
            autoComplete="off"
            autoCapitalize="words"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint={index < NAME_FIELDS.length - 1 ? "next" : "done"}
            className="min-w-0 flex-1 bg-transparent px-3 text-[1rem] font-semibold text-primary-ink outline-none"
          />
        </div>
      ))}
    </div>
  );
}

/**
 * Both sheets side by side on ruled paper with a margin line: yours in your
 * pen, theirs in ink, each answer with its points. The row you both wrote the
 * same (as the server scored it) is marked over in marigold.
 */
function NameSheet({
  round,
  same,
  partnerName,
  calm,
}: {
  round: NameRound;
  same: SameAnswer | null;
  partnerName: string;
  /** Shown as it stands: already there, or reduced motion. */
  calm: boolean;
}) {
  return (
    <motion.div
      data-sheet
      // It rises less than the gap below it, so it never reaches the totals.
      initial={calm ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...LIFT, opacity: INK }}
      className="relative mx-3.5 mt-5 overflow-hidden rounded-[0.5rem] bg-paper text-ink card-shadow"
    >
      {/* The margin line is printed on the paper; a row marked over covers it. */}
      <span aria-hidden className="absolute inset-y-0 left-[5.25rem] border-l-[1.5px] border-primary/45" />
      <div role="table" aria-label={`Your sheet and ${partnerName}'s`} className="relative">
        <div role="row" className={cn(COLUMNS, "min-h-9 items-center border-b border-border")}>
          <span role="columnheader">
            <span className="sr-only">Field</span>
          </span>
          <span role="columnheader" className="truncate px-2.5 font-title text-[0.8125rem] text-primary-ink">
            You
          </span>
          <span role="columnheader" className="truncate px-2.5 font-title text-[0.8125rem] text-muted-foreground">
            {partnerName}
          </span>
        </div>
        {NAME_FIELDS.map((field) => (
          <SheetRow key={field} field={field} result={round.fields[field]} same={same?.field === field} calm={calm} />
        ))}
      </div>
    </motion.div>
  );
}

function SheetRow({
  field,
  result,
  same,
  calm,
}: {
  field: NameField;
  result: NameFieldResult;
  same: boolean;
  calm: boolean;
}) {
  return (
    <div role="row" className={cn(COLUMNS, "relative min-h-11 items-center border-b border-border last:border-b-0")}>
      {same && (
        // Marked over like a highlighter, once the sheet has landed.
        <motion.span
          aria-hidden
          className="absolute inset-0 bg-marigold"
          initial={calm ? false : { clipPath: "inset(0 100% 0 0)" }}
          animate={{ clipPath: "inset(0 0% 0 0)" }}
          transition={{ ...INK, delay: calm ? 0 : INK.duration }}
        />
      )}
      <span
        role="rowheader"
        className={cn("relative px-2.5 font-title text-[0.8125rem]", same ? "text-ink" : "text-muted-foreground")}
      >
        {FIELD_LABELS[field]}
        {same && <span className="sr-only">, the same</span>}
      </span>
      <Answer text={result.mine} points={result.mineScore} pen={same ? "same" : "mine"} />
      <Answer text={result.theirs} points={result.theirsScore} pen={same ? "same" : "theirs"} />
    </div>
  );
}

/** One answer and its points: yours in rani, theirs in ink, both in ink on a marigold row. */
function Answer({ text, points, pen }: { text: string; points: number; pen: "mine" | "theirs" | "same" }) {
  return (
    <span
      role="cell"
      className={cn(
        "relative px-2.5 py-2 text-[0.9375rem] leading-snug [overflow-wrap:anywhere]",
        pen === "same" ? "font-bold text-ink" : "font-semibold",
        pen === "mine" && "text-primary-ink",
        pen === "theirs" && "text-ink",
      )}
    >
      {text === "" ? (
        <>
          <span aria-hidden className="text-muted-foreground">
            —
          </span>
          <span className="sr-only">Nothing</span>
        </>
      ) : (
        text
      )}
      <span className={cn("ml-1.5 text-[0.75rem] font-semibold", pen === "same" ? "text-ink" : "text-muted-foreground")}>
        {points}
        <span className="sr-only"> points</span>
      </span>
    </span>
  );
}

/** Where the game stands: your total in your pen, theirs beside it. */
function Totals({ totals, partnerName }: { totals: { mine: number; theirs: number }; partnerName: string }) {
  const label = "block truncate text-[0.8125rem] font-semibold [font-stretch:100%] text-muted-foreground";
  return (
    <div className="mx-[22px] mt-4 flex justify-between gap-4 font-shout text-[1.3rem] leading-tight">
      <p className="text-primary-ink">
        {totals.mine}
        <small className={label}>You</small>
      </p>
      <p className="min-w-0 text-right">
        {totals.theirs}
        <small className={label}>{partnerName}</small>
      </p>
    </div>
  );
}
