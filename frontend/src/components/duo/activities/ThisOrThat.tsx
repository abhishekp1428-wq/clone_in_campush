import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Flag } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChartCard } from "@/components/duo/games/boards/ChartCard";
import { stocksOf } from "@/components/duo/games/boards/chartStocks";
import { type StripRow, TicketStrip } from "@/components/duo/games/boards/TicketStrip";
import { GameShell } from "@/components/duo/games/GameShell";
import { INK as INK_PEN } from "@/components/duo/games/marks/papers";
import { ACTIVITIES } from "@/config/activities";
import { type ChoiceRun, choiceQuestion, handRows, handSides, optionPhrase } from "@/lib/activities";
import { headline } from "@/lib/games/thisOrThat";
import { CROSSFADE, DEAL, DEAL_CLEAR, DEAL_WORDS, INK, INK_MS, SPRING } from "@/lib/motion";
import { cn } from "@/lib/utils";
import type { Choice, ConversationStarter, DuoParticipant } from "@/types";
import { RevealCountdown } from "./ActivityShell";
import { markFinishSeen } from "./finishSeen";
import { useLeave, useTalk } from "./gameHooks";
import { FinishActions, FinishStub, GAME_ENDED, GameFinish, PILL, Problem, RunOpening, WRAP_WORDS } from "./gameParts";
import type { ActivityScreenProps } from "./types";
import { useRun } from "./useRun";

/** A pick made on this screen, until the run the server sends has it. */
interface LocalPick {
  runId: string;
  id: string;
  choice: Choice;
  flag: boolean;
}

/**
 * This or That on chart paper: ten cards answered in one go, a tap a card,
 * and nothing of theirs until both hands are in; then one 3·2·1 and the strip
 * prints. Picks show at once and go to the server one at a time behind them;
 * one that fails comes back off the screen, with the cards after it, to pick
 * again. An older run (a question at a time on the server) plays the same way
 * here: its picks just come back as the strip at the end.
 */
export function ThisOrThat({ duo, partner, presence, live, onClose, onTalk, unseen }: ActivityScreenProps) {
  const info = ACTIVITIES.this_or_that;
  const reduce = useReducedMotion() === true;
  const { run, error, limit, answer, end, restart } = useRun(duo, "this_or_that", { unseen });
  const talk = useTalk(duo.id, onTalk);
  const leave = useLeave(end, onClose);
  const [local, setLocal] = useState<readonly LocalPick[]>([]);
  // The card just picked stays while its ring inks; then the next is dealt.
  const [holding, setHolding] = useState<string | null>(null);
  const hold = useRef<number | undefined>(undefined);
  // "I'll defend this": the next pick carries the flag.
  const [armed, setArmed] = useState(false);
  // Focus was on the card when it was picked, so the next card takes it.
  const refocus = useRef(false);
  const band = useRef<HTMLDivElement>(null);
  const queue = useRef<LocalPick[]>([]);
  const flushing = useRef(false);

  useEffect(() => () => window.clearTimeout(hold.current), []);

  const flush = useCallback(async () => {
    if (flushing.current) return;
    flushing.current = true;
    try {
      for (let next = queue.current[0]; next; next = queue.current[0]) {
        const sent = await answer(next.id, { type: "choice", choice: next.choice, flag: next.flag });
        if (!sent) {
          // That pick and the ones after it come off the screen, to be made again.
          const failed = new Set(queue.current.map((made) => made.id));
          queue.current = [];
          setLocal((old) => old.filter((made) => !failed.has(made.id)));
          return;
        }
        queue.current.shift();
      }
    } finally {
      flushing.current = false;
    }
  }, [answer]);

  const shell = (children: ReactNode, onEnd?: () => void) => (
    <GameShell
      title={info.title}
      kind="this_or_that"
      partner={partner}
      presence={presence}
      onClose={onClose}
      menu={onEnd ? { onEnd } : undefined}
    >
      {children}
    </GameShell>
  );

  if (!run) return shell(<RunOpening error={error} limit={limit} onRetry={restart} />);

  if (run.ended) {
    return shell(
      <div className="flex flex-1 flex-col">
        <p className="sr-only" aria-live="polite">
          {GAME_ENDED}
        </p>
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

  // Both hands are in (the last ring inked first).
  if (run.status === "completed" && holding === null) {
    return shell(
      <Reveal
        key={run.id}
        run={run}
        partner={partner}
        reduce={reduce}
        error={error}
        onAgain={restart}
        onTalk={talk}
        onDone={onClose}
      />,
    );
  }

  const kept = new Map<string, { choice: Choice; flag: boolean }>();
  for (const made of local) if (made.runId === run.id) kept.set(made.id, made);
  for (const round of run.rounds) kept.set(round.questionId, { choice: round.mine, flag: round.mineFlag });
  for (const sealed of run.sealed) kept.set(sealed.questionId, { choice: sealed.mine, flag: sealed.flag });

  const total = run.questionIds.length;
  const done = run.questionIds.filter((id) => kept.has(id)).length;
  const cardId = holding ?? run.questionIds.find((id) => !kept.has(id)) ?? null;
  const index = cardId === null ? total : run.questionIds.indexOf(cardId);
  const question = cardId === null ? undefined : choiceQuestion("this_or_that", cardId);
  const flaggedId = run.questionIds.find((id) => kept.get(id)?.flag) ?? null;
  const flagged = flaggedId === null ? undefined : choiceQuestion("this_or_that", flaggedId);
  const flaggedPick = flaggedId === null ? undefined : kept.get(flaggedId);

  const pick = (id: string, choice: Choice) => {
    // Not the card before this one, still leaving; nor one that's picked already.
    if (kept.has(id) || (holding !== null && holding !== id)) return;
    refocus.current = band.current?.contains(document.activeElement) ?? false;
    const made: LocalPick = { runId: run.id, id, choice, flag: armed && run.hand && flaggedId === null };
    setLocal((old) => [...old.filter((other) => other.runId === run.id), made]);
    setArmed(false);
    setHolding(id);
    window.clearTimeout(hold.current);
    hold.current = window.setTimeout(() => setHolding(null), INK_MS);
    queue.current.push(made);
    void flush();
  };

  // Opaque both ways, as paper is: the answered card slides off the next, which
  // rises from where it lay on the pad. A tap on the next goes through at once.
  const tilt = index % 2 === 0 ? -0.6 : 0.5;
  const deal = reduce
    ? { initial: { zIndex: 1 }, animate: { zIndex: 1 }, exit: { opacity: 0, zIndex: 2, pointerEvents: "none" }, transition: CROSSFADE }
    : {
        initial: { y: PAD_DROP, scale: PAD_SCALE, rotate: 0, zIndex: 1 },
        animate: { x: 0, y: 0, scale: 1, rotate: tilt, zIndex: 1 },
        exit: { x: "-118%", y: -12, rotate: -7, zIndex: 2, pointerEvents: "none" },
        transition: DEAL,
      };

  return shell(
    <div className="flex flex-1 flex-col">
      {/* Two lines kept for the question, so a short one doesn't pull the card up as it deals. */}
      <div className="mx-5 mt-6 grid min-h-[2.3em] items-end text-center font-display text-[clamp(22px,8vw,1.75rem)] leading-[1.15]">
        <AnimatePresence initial={false}>
          {question && (
            <motion.h1
              key={question.id}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, transition: DEAL_WORDS.out }}
              transition={DEAL_WORDS.in}
              className={cn("[grid-area:1/1]", WRAP_WORDS)}
            >
              {question.prompt}
            </motion.h1>
          )}
        </AnimatePresence>
      </div>

      <div ref={band} className="relative mt-7 px-5 [overflow-x:clip]">
        {cardId !== null && <Pad index={index} left={total - index - 1} />}
        <div className="relative grid min-h-[min(22rem,calc(var(--app-h)/2.4))]">
          <AnimatePresence initial={false}>
            {question && cardId !== null && (
              <motion.div
                key={cardId}
                initial={deal.initial}
                animate={deal.animate}
                exit={deal.exit}
                transition={deal.transition}
                className="[grid-area:1/1]"
              >
                <ChartCard
                  index={index}
                  prompt={question.prompt}
                  labels={[question.options[0].label, question.options[1].label]}
                  last={index === total - 1}
                  picked={kept.get(cardId)?.choice ?? null}
                  focusOnArrive={refocus.current}
                  onPick={(side) => pick(cardId, side)}
                />
              </motion.div>
            )}
          </AnimatePresence>
          {cardId !== null && !question && (
            <p className="m-auto text-center [grid-area:1/1]">This card didn't load. Update the app to play it.</p>
          )}
          {cardId === null && (
            <Waiting
              partnerName={partner.name}
              live={live}
              bothIn={run.partnerProgress >= total}
              focus={refocus.current}
              onDone={onClose}
            />
          )}
        </div>
      </div>

      <Progress total={total} mine={done} theirs={run.partnerProgress} partnerName={partner.name} />

      <div className="mt-4 flex min-h-12 flex-col items-center px-5">
        {run.hand && flagged && flaggedPick ? (
          <p className="flex items-center gap-2 text-center text-sm text-muted-foreground">
            <Flag className="h-4 w-4 shrink-0" aria-hidden />
            {`You'll defend ${optionPhrase(flagged.options[flaggedPick.choice])}.`}
          </p>
        ) : run.hand && cardId !== null ? (
          <button
            type="button"
            aria-pressed={armed}
            onClick={() => setArmed((on) => !on)}
            className={cn(
              "inline-flex min-h-11 items-center gap-2 rounded-full px-5 font-title text-[0.938rem] transition-colors",
              armed ? "bg-primary text-ink" : "ring-1 ring-inset ring-border hover:bg-card",
            )}
          >
            <Flag className={cn("h-4 w-4", armed && "fill-current")} aria-hidden />
            I'll defend this
          </button>
        ) : null}
      </div>
      <div className="px-5 pt-2">
        <Problem error={error} />
      </div>
    </div>,
    leave,
  );
}

/** How far each sheet of the pad peeks out below the one on it, and how much narrower it is, in px. */
const PAD_DROP = 7;
const PAD_STEP = 9;
/** A card's size while it's still the pad's top sheet, as its Deal starts. */
const PAD_SCALE = 0.95;

/** The cards still to come, peeking under the one on top: the next in its two stocks, then one more. */
function Pad({ index, left }: { index: number; left: number }) {
  const sheets = [1, 2].filter((depth) => depth <= left);
  return (
    <>
      {sheets.reverse().map((depth) => {
        const [first, second] = stocksOf(index + depth);
        return (
          <div
            key={depth}
            aria-hidden
            className="absolute bottom-0 top-0 flex overflow-hidden rounded-[0.5rem] soft-shadow"
            style={{
              left: `calc(1.25rem + ${depth * PAD_STEP}px)`,
              right: `calc(1.25rem + ${depth * PAD_STEP}px)`,
              translate: `0 ${depth * PAD_DROP}px`,
            }}
          >
            <span className={cn("flex-1", first)} />
            <span className={cn("flex-1", second)} />
          </div>
        );
      })}
    </>
  );
}

/**
 * Honest ticks along a paper strip, one a card, filled in rani as you answer;
 * their pencil mark (ink) sits under how many they've answered, never which.
 */
function Progress({
  total,
  mine,
  theirs,
  partnerName,
}: {
  total: number;
  mine: number;
  theirs: number;
  partnerName: string;
}) {
  const at = theirs > 0 ? ((Math.min(theirs, total) - 0.5) / total) * 100 : 0;
  return (
    <div
      role="progressbar"
      aria-label="Your cards"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={mine}
      aria-valuetext={`${mine} of ${total}. ${partnerName} has answered ${theirs}.`}
      className="relative mx-5 mt-8 overflow-hidden rounded-[0.35rem] bg-paper px-3 pb-3.5 pt-2.5"
    >
      <div className="grid" style={{ gridTemplateColumns: `repeat(${total}, minmax(0, 1fr))` }}>
        {Array.from({ length: total }, (_, i) => (
          <span key={i} className="flex justify-center">
            <span
              data-tick={i < mine ? "mine" : "open"}
              className={cn("h-3.5 w-[5px] rounded-[2px]", i < mine ? "bg-primary ring-1 ring-ink" : "bg-ink/20")}
            />
          </span>
        ))}
      </div>
      {theirs > 0 && (
        <motion.span
          aria-hidden
          data-their-mark
          className="pointer-events-none absolute inset-x-3 bottom-1 block h-[7px]"
          initial={false}
          animate={{ x: `${at}%` }}
          transition={SPRING.card}
        >
          <svg viewBox="0 0 10 7" className="absolute left-0 top-0 h-[7px] w-[10px] -translate-x-1/2">
            <path d="M 5 0 L 10 7 H 0 Z" fill={INK_PEN} />
          </svg>
        </motion.span>
      )}
    </div>
  );
}

/** Your hand is in: plain words where the card was, after it has gone. */
function Waiting({
  partnerName,
  live,
  bothIn,
  focus,
  onDone,
}: {
  partnerName: string;
  live: boolean;
  /** Theirs was in already: the reveal comes as soon as your last pick lands. */
  bothIn: boolean;
  /** The last card had focus: the words take it, so it isn't lost. */
  focus: boolean;
  onDone: () => void;
}) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (focus) ref.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      // Once the last card has left the band.
      transition={{ ...INK, delay: DEAL_CLEAR }}
      className="m-auto flex flex-col items-center px-3 text-center [grid-area:1/1]"
    >
      <p ref={ref} tabIndex={-1} aria-live="polite" className="text-balance text-[1.0625rem] outline-none">
        {live && !bothIn && (
          <i aria-hidden className="mr-2 inline-block h-2 w-2 rounded-full bg-success align-[0.08em]" />
        )}
        {bothIn
          ? "Both hands are in."
          : live
            ? `Done. Waiting for ${partnerName}`
            : `${partnerName} plays theirs later`}
      </p>
      <button
        type="button"
        onClick={onDone}
        className={cn(PILL, "mt-5 w-auto px-6 ring-1 ring-inset ring-border transition-colors hover:bg-card")}
      >
        Back to games
      </button>
    </motion.div>
  );
}

/** The strip's rows, in the hand's order (a card this build doesn't have is left out). */
function stripRows(run: ChoiceRun): StripRow[] {
  return run.rounds.flatMap((round) => {
    const question = choiceQuestion("this_or_that", round.questionId);
    if (!question) return [];
    return [
      {
        questionId: round.questionId,
        index: run.questionIds.indexOf(round.questionId),
        prompt: question.prompt,
        labels: [question.options[0].label, question.options[1].label] as const,
        mine: round.mine,
        theirs: round.theirs,
        mineFlag: round.mineFlag,
        theirsFlag: round.theirsFlag,
      },
    ];
  });
}

type Stage = "count" | "print" | "done";

/**
 * Both hands in: one 3·2·1, the strip prints, then the headline, the stub (when
 * the Duo kept a moment) and the ways on. A tap skips straight to the end.
 */
function Reveal({
  run,
  partner,
  reduce,
  error,
  onAgain,
  onTalk,
  onDone,
}: {
  run: ChoiceRun;
  partner: DuoParticipant;
  reduce: boolean;
  error: string | null;
  onAgain: () => void;
  onTalk: (starter: ConversationStarter | null) => void;
  onDone: () => void;
}) {
  const [stage, setStage] = useState<Stage>("count");
  const [skipped, setSkipped] = useState(false);
  const rows = useMemo(() => stripRows(run), [run]);
  const found = useMemo(() => headline(handRows(run), partner.name), [run, partner.name]);
  const printed = useCallback(() => setStage("done"), []);

  // Once the strip is on screen, this device has seen the finish (Ruling 31).
  useEffect(() => {
    if (stage !== "count") markFinishSeen(run.id);
  }, [stage, run.id]);

  const skip = () => {
    if (stage === "done") return;
    setSkipped(true);
    setStage("done");
  };
  const still = reduce || skipped;
  const shown = stage === "done";

  return (
    // A tap anywhere skips the show; the ways on come once it's over.
    <div className="flex flex-1 flex-col" onClick={shown ? undefined : skip}>
      <p className="sr-only" aria-live="polite">
        {shown && found ? found.line : ""}
      </p>
      {stage === "count" ? (
        <div className="relative min-h-[16rem] flex-1">
          <RevealCountdown onDone={() => setStage("print")} />
        </div>
      ) : (
        <>
          <motion.h1
            aria-hidden={!shown}
            initial={still ? false : { opacity: 0 }}
            animate={{ opacity: shown ? 1 : 0 }}
            transition={INK}
            className={cn(
              "mx-5 mt-[26px] text-balance text-center font-display text-[clamp(24px,8.5vw,2rem)] leading-[1.08]",
              WRAP_WORDS,
            )}
          >
            {found?.line ?? "That's all of them."}
          </motion.h1>
          <div className="mt-5">
            <TicketStrip
              key={skipped ? "whole" : "printing"}
              rows={rows}
              partnerName={partner.name}
              printing={!still}
              onPrinted={printed}
            />
          </div>
          <motion.div
            inert={!shown}
            initial={still ? false : { opacity: 0 }}
            animate={{ opacity: shown ? 1 : 0 }}
            transition={INK}
            className="flex flex-1 flex-col"
          >
            {run.moment && (
              <FinishStub title={ACTIVITIES.this_or_that.title} line={handSides(run)} at={run.completedAt ?? run.updatedAt} />
            )}
            <FinishActions
              error={error}
              onAgain={onAgain}
              onTalk={() => onTalk(found?.starter ?? null)}
              onDone={onDone}
            />
          </motion.div>
        </>
      )}
    </div>
  );
}
