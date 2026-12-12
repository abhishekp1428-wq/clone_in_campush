import { motion, useReducedMotion } from "framer-motion";
import { type FormEvent, type ReactNode, useRef, useState } from "react";
import { GameShell } from "@/components/duo/games/GameShell";
import { ACTIVITIES } from "@/config/activities";
import { NAME_GAME_ROUNDS } from "@/data/duoActivities";
import { leadLine, roundStarter, sameAnswer, talkLabel, totalsAfter } from "@/lib/games/npat";
import { finishHeading } from "@/lib/games/results";
import { INK, LIFT } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { starterFor } from "@/state/duo/activities";
import { scoredFinish } from "@/lib/games/results";
import type { NameField, NameRound } from "@/types";
import { useLeave, useTalk } from "./gameHooks";
import { GAME_ENDED, GameFinish, PILL, Problem, RunOpening } from "./gameParts";
import { type ClockSample, TIME_MS, useSheetClock } from "./nameClock";
import { NameFields } from "./NameFields";
import { NameSheet, Totals } from "./NameSheet";
import { TimerBar } from "./TimerBar";
import type { ActivityScreenProps } from "./types";
import { useRun } from "./useRun";

const KIND = "name_place_animal_thing";

type Draft = Record<NameField, string>;
const EMPTY: Draft = { name: "", place: "", animal: "", thing: "" };

const TIME_UP = "Time's up. Your sheet is in.";

type Phase = "ready" | "writing" | "reveal" | "sealed" | "allIn" | "finish" | "ended";

/** The letter on a round of paper, a little crooked, in your pen. */
const DISC = "mx-auto grid h-[92px] w-[92px] shrink-0 place-items-center rounded-full bg-paper card-shadow";
const DISC_LETTER = "mt-1.5 font-display text-[3.2rem] leading-none";
const CAPTION = "mt-3 text-center font-title text-[0.8125rem] tabular-nums text-muted-foreground";

/**
 * Name Place Animal Thing: three letters. You open each one yourself, and from
 * the moment it shows you have sixty seconds to write a name, a place, an
 * animal and a thing that start with it. Your sheet is sealed until the other
 * person's is in too; then the two go side by side, scored by the server.
 * You can play ahead: sheets that come back while you write wait until you
 * hand yours in.
 */
export function NameGame({ duo, partner, presence, onClose, onTalk, unseen }: ActivityScreenProps) {
  const info = ACTIVITIES[KIND];
  const reduce = useReducedMotion() === true;
  const talkWith = useTalk(duo.id, onTalk);
  const { run, error, refused, limit, busy, answer, end, restart } = useRun(duo, KIND, { unseen });
  const [opened, setOpened] = useState<string | null>(null);
  // Revealed sheets this screen has moved past; the next one is on screen once you're not writing.
  const [seen, setSeen] = useState(0);
  // What was already there when the run was first seen: shown as it stands, never played in.
  // `finished`: the game was over by then, so its last sheet was never on this screen.
  const [found, setFound] = useState<{ sheet: number | null; letter: string | null; finished: boolean }>({
    sheet: null,
    letter: null,
    finished: false,
  });
  // When this phone opened the round: the deadline it measured itself (Ruling 20).
  const [sample, setSample] = useState<ClockSample | null>(null);
  // The round whose open is on its way: its clock waits for that measure.
  const [opening, setOpening] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ key: string | null; values: Draft }>({ key: null, values: EMPTY });
  // The clock handed the last sheet in: said once, in the view that follows (true until that view is known).
  const [timeUp, setTimeUp] = useState<boolean | string>(false);
  // The round whose sheet didn't go in after its time was up.
  const [stuck, setStuck] = useState<string | null>(null);
  // An open or a sheet on its way: a second tap before the screen redraws sends nothing.
  const sending = useRef(false);
  // Rounds whose open has been sent.
  const tried = useRef(new Set<string>());
  const leave = useLeave(end, onClose);

  if (run && run.id !== opened) {
    const over = run.status === "completed";
    const writingNow = !over && run.openRound !== null;
    setOpened(run.id);
    setSeen(over || writingNow || run.rounds.length === 0 ? run.rounds.length : run.rounds.length - 1);
    setFound({
      sheet: over || writingNow || run.rounds.length === 0 ? null : run.rounds.length,
      letter: writingNow ? `${run.id}:${run.openRound}` : null,
      finished: over,
    });
    setSample(null);
    setTimeUp(false);
    setStuck(null);
  }

  const over = run?.status === "completed";
  const writing = run !== undefined && !over && run.openRound !== null;
  const key = writing ? `${run.id}:${run.openRound}` : null;
  const clock = useSheetClock({
    sheet: key,
    openedAt: run?.openedAt ?? null,
    sample,
    held: key !== null && opening === key,
    busy,
    onExpire: () => handIn(true),
  });

  if (key !== null && draft.key !== key) setDraft({ key, values: EMPTY });
  const values = draft.key === key ? draft.values : EMPTY;

  /** Sends the sheet as it stands, unless something is already on its way. Says whether it went. */
  function handIn(auto: boolean): boolean {
    if (!run || key === null || run.openRound === null || sending.current || (!auto && busy)) return false;
    const sheet = key;
    const late = auto || clock.expired;
    sending.current = true;
    void answer(`r${run.openRound}`, { type: "names", ...values })
      .then((next) => {
        if (next && auto) setTimeUp(true);
        if (!next && late) setStuck(sheet);
      })
      .finally(() => {
        sending.current = false;
      });
    return true;
  }

  const shell = (children: ReactNode, onEnd?: () => void) => (
    // The round goes under the letter, not in the header's aside: beside this long a name it would wrap.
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

  const rounds = run.rounds;
  const handedIn = rounds.length + run.sealed.length;
  // The revealed sheet on screen: the first you haven't moved past, but never over your writing.
  const current = !writing && rounds.length > seen ? seen + 1 : null;
  // Ended or finished is the server's word (`ended`), never a guess from a missing winner.
  const phase: Phase =
    over && run.ended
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

  // "Time's up" belongs to the first view after the clock handed the sheet in, and to no later one.
  const view = `${phase}:${current ?? ""}:${handedIn}:${rounds.length}`;
  if (timeUp === true && phase !== "writing") setTimeUp(view);
  const sayTimeUp = phase !== "writing" && (timeUp === true || timeUp === view);

  const shownRound = current === null ? undefined : rounds[current - 1];
  const same = shownRound ? sameAnswer(shownRound) : null;
  const shownTotals = current === null ? run.totals : totalsAfter(run, current);
  // The round leads, so two sheets that read alike are each heard.
  const sheetLine = shownRound
    ? `Round ${current}. ${leadLine(shownTotals, partner.name)}${same ? ` And you both wrote ${same.answer}.` : ""}`
    : "";

  const announcement =
    phase === "writing"
      ? (clock.mark ?? `The letter is ${run.openLetter ?? ""}.`)
      : phase === "reveal"
        ? `${sayTimeUp ? `${TIME_UP} ` : ""}${sheetLine}`
        : phase === "sealed" || phase === "allIn"
          ? sayTimeUp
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
    setOpening(roundKey);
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
      setOpening(null);
    }
  };

  const moveOn = () => {
    if (current === null) return;
    setSeen(current);
    setTimeUp(false);
  };

  const talk = (round: NameRound) => talkWith(roundStarter(round));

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
    // A finish you missed (Ruling 31) shows how it ended, as the other games'
    // finishes do: the last sheet, as it stands. Watched live, it was just on screen.
    const lastSheet = found.finished ? rounds[rounds.length - 1] : undefined;
    body = (
      <GameFinish
        finish={phase === "ended" || run.winner === null ? null : scoredFinish(KIND, run.winner, run.totals, partner.name)}
        runId={run.id}
        at={run.completedAt ?? run.updatedAt}
        error={error}
        reduce={reduce}
        onAgain={restart}
        onTalk={() => talkWith(starterFor(run, partner.name))}
        onDone={onClose}
      >
        {lastSheet && <NameSheet key={`${run.id}:last`} round={lastSheet} partnerName={partner.name} calm />}
        <Totals totals={run.totals} partnerName={partner.name} />
      </GameFinish>
    );
  } else if (phase === "writing") {
    const submit = (event: FormEvent) => {
      event.preventDefault();
      handIn(false);
    };
    // Past zero the sheet stays as it stood, and Hand it in sends it again. One refused
    // for its words would only be refused again, so that one can still be changed.
    const frozen = clock.expired && !refused;
    const problem = clock.expired && stuck === key && error ? `Time's up, but your sheet didn't go in. ${error}` : error;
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
        <TimerBar key={String(clock.deadline)} deadline={clock.deadline} seconds={clock.seconds} reduce={reduce} />
        <NameFields
          letter={run.openLetter ?? ""}
          values={values}
          readOnly={busy || frozen}
          onChange={(field, value) => {
            if (frozen) return;
            setDraft((was) => ({ key, values: { ...(was.key === key ? was.values : EMPTY), [field]: value } }));
          }}
          onDone={() => handIn(false)}
        />
        <Actions error={problem}>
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
