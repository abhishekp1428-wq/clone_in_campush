import { motion, useReducedMotion } from "framer-motion";
import {
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Daisy } from "@/components/duo/games/boards/Daisy";
import { gridStep, useRovingFocus } from "@/components/duo/games/boards/rovingFocus";
import { InkPath } from "@/components/motion/InkPath";
import { useTextScale } from "@/hooks/useNarrowerThanText";
import { GAME_ENDED, GameFinish, PILL, Problem, RunOpening, WRAP_WORDS } from "@/components/duo/activities/gameParts";
import { GameShell } from "@/components/duo/games/GameShell";
import { useSize, scaledRing } from "@/components/duo/activities/inkRing";
import { useLeave, useOneAtATime, moveRadio, useTalk } from "@/components/duo/activities/gameHooks";
import { ACTIVITIES } from "@/config/activities";
import { firstName } from "@/lib/campus";
import { keyName, petalsFinish, petalsGuessLine, petalsWaitLine, hintLine, offerLine, offersLabel, pickHeading, PICK_DETAIL, giveLabel, wordGivenLine, blanksName, petalsLeftLine } from "@/lib/games/petals";
import { FINISH_HOLD_MS, INK, SPRING, DEAL_STAGGER } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { starterFor } from "@/state/duo/activities";
import type { PetalsGuess, PetalsOffer, PetalsRun } from "@/types";
import { INK as PRINT, THEM, YOU } from "@/components/duo/games/marks/papers";
import { useSteppedAway } from "./useTurnMove";
import type { ActivityScreenProps } from "./types";
import { useRun } from "./useRun";

const KIND = "petals";
const LETTERS = Array.from({ length: 26 }, (_, index) => String.fromCharCode(65 + index));
const LETTER_GRID = gridStep(9, 26);
const KEY_RING = "M16 4C9.5 4 5 10 5 22s4.5 18 11 18 11-6 11-18S22.5 4 16 4";
const KEY_STRIKE = "M7 26L25 18";
const RING_BOARD = { width: 100, height: 120 };
const RING = "M50 4C20 4 4 22 5 58s16 58 46 57 44-24 44-58S82 6 46 6";
const RING_REACH = 6;
const OFFER_TILTS = [-2, 1, -1] as const;

interface SeenRun {
  id: string;
  status: PetalsRun["status"];
}

interface GuessSeen {
  id: string;
  count: number;
  hasWord: boolean;
}

function petalsStep(index: number, key: string): number | null {
  if (key.length === 1 && /^[a-z]$/i.test(key)) return key.toUpperCase().charCodeAt(0) - 65;
  return LETTER_GRID(index, key);
}

/** Petals reads each phase, guess, word and result from the current server run. */
export function Petals({ duo, partner, presence, live, onClose, onTalk, unseen }: ActivityScreenProps) {
  const reduce = useReducedMotion() === true;
  const { run, error, limit, busy, answer, end, restart } = useRun(duo, KIND, { unseen });
  const left = useSteppedAway(live, run?.id);
  const leave = useLeave(end, onClose);
  const talk = useTalk(duo.id, onTalk);
  const once = useOneAtATime();
  const [pickedOffer, setPickedOffer] = useState<number | null>(null);
  const [falling, setFalling] = useState<number | null>(null);
  const [latestGuess, setLatestGuess] = useState("");
  const [wordGiven, setWordGiven] = useState("");
  const [seenRun, setSeenRun] = useState<SeenRun | null>(null);
  const [holdingRun, setHoldingRun] = useState<string | null>(null);
  // The run whose finish was held on screen: its last guess was already read out.
  const [heldRun, setHeldRun] = useState<string | null>(null);
  const answerRef = useRef(answer);
  const runRef = useRef(run);
  const busyRef = useRef(busy);
  answerRef.current = answer;
  runRef.current = run;
  busyRef.current = busy;

  if (run && seenRun?.id !== run.id) {
    setSeenRun({ id: run.id, status: run.status });
    if (holdingRun !== null) setHoldingRun(null);
  } else if (run && seenRun && seenRun.status !== "completed" && run.status === "completed") {
    setSeenRun({ id: run.id, status: run.status });
    if (!run.ended && !reduce) {
      setHoldingRun(run.id);
      setHeldRun(run.id);
    }
  } else if (run && seenRun && seenRun.status !== run.status) {
    setSeenRun({ id: run.id, status: run.status });
  }

  const holding = Boolean(run && !run.ended && !reduce && holdingRun === run.id);
  useEffect(() => {
    if (!holding) return;
    const timer = window.setTimeout(() => setHoldingRun(null), FINISH_HOLD_MS);
    return () => window.clearTimeout(timer);
  }, [holding]);

  useEffect(() => {
    if (!run || run.offers === null || run.status === "completed") setPickedOffer(null);
  }, [run?.id, run?.offers, run?.status, run]);

  const lastGuess = useRef<GuessSeen | null>(run ? { id: run.id, count: run.guesses.length, hasWord: run.pattern !== null } : null);
  useEffect(() => {
    if (!run) {
      lastGuess.current = null;
      setLatestGuess("");
      setWordGiven("");
      return;
    }
    const before = lastGuess.current;
    if (!before || before.id !== run.id) {
      lastGuess.current = { id: run.id, count: run.guesses.length, hasWord: run.pattern !== null };
      setLatestGuess("");
      setWordGiven("");
      return;
    }
    if (run.guesses.length > before.count) {
      const newest = run.guesses[run.guesses.length - 1];
      if (newest) setLatestGuess(petalsGuessLine(newest, run.setter === "me", run.wrong, partner.name));
      setWordGiven("");
    } else if (!before.hasWord && run.pattern !== null) {
      setWordGiven(wordGivenLine(partner.name));
      setLatestGuess("");
    }
    lastGuess.current = { id: run.id, count: run.guesses.length, hasWord: run.pattern !== null };
  }, [run, partner.name]);

  const runId = run?.id;
  const wrong = run?.wrong;
  const lastWrong = useRef<{ id: string; wrong: number } | null>(run ? { id: run.id, wrong: run.wrong } : null);
  useEffect(() => {
    if (runId === undefined || wrong === undefined) {
      lastWrong.current = null;
      setFalling(null);
      return;
    }
    const before = lastWrong.current;
    if (!before || before.id !== runId) {
      lastWrong.current = { id: runId, wrong };
      setFalling(null);
      return;
    }
    lastWrong.current = { id: runId, wrong };
    if (reduce) {
      setFalling(null);
      return;
    }
    if (wrong <= before.wrong) return;
    setFalling(wrong);
    const timer = window.setTimeout(() => setFalling((current) => (current === wrong ? null : current)), 450);
    return () => window.clearTimeout(timer);
  }, [runId, wrong, reduce]);

  const shell = (children: ReactNode, hasRun = false, announcement = "") => (
    <GameShell
      title={ACTIVITIES[KIND].title}
      kind={KIND}
      partner={partner}
      presence={presence}
      onClose={onClose}
      menu={hasRun && run && run.status !== "completed" ? { onEnd: leave } : undefined}
    >
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
      {children}
    </GameShell>
  );

  const sendLetter = useCallback(
    (letter: string) => {
      void once(async () => {
        const current = runRef.current;
        if (
          !current ||
          current.status === "completed" ||
          current.ended ||
          current.turn !== "me" ||
          current.pattern === null ||
          busyRef.current ||
          current.guesses.some((guess) => guess.letter === letter)
        ) {
          return;
        }
        await answerRef.current(`g${current.guesses.length + 1}`, { type: "letter", letter });
      });
    },
    [once],
  );

  if (!run) {
    return shell(
      <div className="flex min-w-0 flex-1 flex-col [&>*]:min-w-0 [&>*]:w-full">
        <RunOpening error={error} limit={limit} onRetry={restart} />
      </div>,
    );
  }

  const over = run.status === "completed";
  const phase = over && !holding ? (run.ended ? "ended" : "finish") : run.offers !== null && run.setter === "me" ? "picking" : run.pattern === null ? "waiting" : run.setter === "me" ? "watching" : "guessing";
  const setter = run.setter === "me";
  const finished = petalsFinish(run, partner.name);
  // Not tied to `busy`: while a send is out the keys and cards stay as they are
  // (no flicker to disabled); sendLetter and giveWord ignore a tap until it lands.
  const canPick = phase === "picking" && run.turn === "me";
  const canGuess = phase === "guessing" && run.turn === "me";
  const announcement =
    phase === "ended"
      ? GAME_ENDED
      : phase === "finish"
        ? [heldRun === run.id ? "" : latestGuess, finished?.heading].filter(Boolean).join(" ")
        : latestGuess || wordGiven;

  const offer = run.offers;

  const giveWord = () => {
    void once(async () => {
      const current = runRef.current;
      if (
        pickedOffer === null ||
        !current ||
        current.status === "completed" ||
        current.ended ||
        current.setter !== "me" ||
        current.turn !== "me" ||
        current.offers === null ||
        busyRef.current
      ) {
        return;
      }
      await answerRef.current("word", { type: "word_pick", choice: pickedOffer });
    });
  };

  const wait = petalsWaitLine(run, { partnerName: partner.name, live, left });
  const hint = run.pattern === null ? "" : hintLine(run, partner.name);
  const daisy = <Daisy wrong={run.wrong} setter={setter} reduce={reduce} falling={falling} />;
  const pattern = run.pattern;

  return shell(
    <div className="flex flex-1 flex-col">
      {phase === "finish" || phase === "ended" ? (
        <GameFinish
          finish={phase === "ended" ? null : finished}
          runId={run.id}
          at={run.completedAt ?? run.updatedAt}
          error={error}
          reduce={reduce}
          onAgain={restart}
          onTalk={() => talk(starterFor(run, partner.name))}
          onDone={onClose}
        >
          {run.word ? <WordStrip run={run} /> : null}
        </GameFinish>
      ) : phase === "picking" ? (
        <>
          {/* Their first name: a display heading has no room for a long full name. */}
          <h1
            className={cn(
              "mx-5 mt-[26px] text-balance text-center font-display text-[clamp(28px,10vw,2.3rem)] leading-[1.05]",
              WRAP_WORDS,
            )}
          >
            {pickHeading(firstName(partner.name))}
          </h1>
          <p className="mx-5 mt-1.5 text-center text-[0.906rem] text-muted-foreground">{PICK_DETAIL}</p>
          <OfferCards
            offers={offer ?? []}
            picked={pickedOffer}
            enabled={canPick}
            reduce={reduce}
            partnerName={partner.name}
            onPick={setPickedOffer}
          />
          <div className="mt-auto px-4 pt-6">
            <Problem error={error} />
            <button
              type="button"
              onClick={giveWord}
              disabled={!canPick || pickedOffer === null || busy}
              className={cn(PILL, "bg-primary text-ink tap disabled:opacity-45")}
            >
              {giveLabel(partner.name)}
            </button>
          </div>
        </>
      ) : phase === "waiting" ? (
        <>
          {daisy}
          <WaitLine heading={wait.heading} detail={wait.detail} />
          <div className="mt-auto px-4 pt-6">
            <Problem error={error} />
          </div>
        </>
      ) : (
        <>
          <Hint text={hint} />
          {daisy}
          {pattern && <Blanks pattern={pattern} word={run.word} setter={setter} />}
          {pattern && (
            <PetalKeys
              guesses={run.guesses}
              setter={setter}
              partnerName={partner.name}
              enabled={canGuess}
              onGuess={sendLetter}
            />
          )}
          <p className="mt-3.5 text-center text-[0.875rem] text-muted-foreground">{petalsLeftLine(run.wrong)}</p>
          {phase === "watching" && <WaitLine heading={wait.heading} detail={wait.detail} />}
          <div className="mt-auto px-4 pt-6">
            <Problem error={error} />
          </div>
        </>
      )}
    </div>,
    true,
    announcement,
  );
}

function Hint({ text }: { text: string }) {
  const separator = " · ";
  const at = text.indexOf(separator);
  return (
    <p className="hint mx-5 mt-1 text-center text-[0.906rem] text-muted-foreground">
      {at < 0 ? text : <>{text.slice(0, at)}{separator}<span className="font-semibold text-foreground">{text.slice(at + separator.length)}</span></>}
    </p>
  );
}

function WaitLine({ heading, detail }: { heading: string; detail: string }) {
  return (
    <p className="mx-5 mt-[18px] min-h-[3.25rem] text-balance text-center">
      <span className="block font-title text-[1.0625rem] leading-snug">{heading}</span>
      {detail && <span className="mt-1.5 block text-[0.875rem] text-muted-foreground">{detail}</span>}
    </p>
  );
}

function OfferCards({
  offers,
  picked,
  enabled,
  reduce,
  partnerName,
  onPick,
}: {
  offers: readonly PetalsOffer[];
  picked: number | null;
  enabled: boolean;
  reduce: boolean;
  partnerName: string;
  onPick: (index: number) => void;
}) {
  const onKeys = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (enabled) moveRadio(event, offers.map((_, index) => index), picked, onPick);
  };
  return (
    <div role="radiogroup" aria-label={offersLabel(partnerName)} onKeyDown={onKeys} className="mx-4 mt-[22px] flex flex-col gap-3">
      {offers.map((value, index) => (
        <OfferCard
          key={`${value.word}-${index}`}
          offer={value}
          index={index}
          checked={picked === index}
          tabStop={picked === null ? index === 0 : picked === index}
          enabled={enabled}
          reduce={reduce}
          onPick={() => onPick(index)}
        />
      ))}
    </div>
  );
}

function OfferCard({
  offer,
  index,
  checked,
  tabStop,
  enabled,
  reduce,
  onPick,
}: {
  offer: PetalsOffer;
  index: number;
  checked: boolean;
  tabStop: boolean;
  enabled: boolean;
  reduce: boolean;
  onPick: () => void;
}) {
  const [ref, { width, height }] = useSize<HTMLButtonElement>();
  const ringWidth = width + RING_REACH * 2;
  const ringHeight = height + RING_REACH * 2;
  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...SPRING.card, delay: reduce ? 0 : index * DEAL_STAGGER, opacity: { ...INK, delay: reduce ? 0 : index * DEAL_STAGGER } }}
      style={{ rotate: OFFER_TILTS[index] ?? 0 }}
    >
      <button
        ref={ref}
        type="button"
        role="radio"
        aria-checked={checked}
        aria-disabled={!enabled}
        tabIndex={tabStop ? 0 : -1}
        onClick={() => enabled && onPick()}
        className="on-paper relative w-full min-h-[4.5rem] rounded-[0.5rem] bg-paper px-4 py-3 text-left text-ink soft-shadow tap disabled:cursor-default"
      >
        <span className="block font-shout text-[clamp(22px,8vw,32px)] leading-none [overflow-wrap:break-word]">{offer.word}</span>
        <span className="mt-1 block text-[0.8125rem] text-muted-foreground [overflow-wrap:break-word]">{offerLine(offer)}</span>
        <svg
          aria-hidden
          viewBox={`0 0 ${ringWidth} ${ringHeight}`}
          className="pointer-events-none absolute overflow-visible"
          style={{ left: -RING_REACH, top: -RING_REACH, width: ringWidth, height: ringHeight }}
        >
          <InkPath d={scaledRing(RING, ringWidth, ringHeight, RING_BOARD)} drawn={checked} stroke={YOU} width={3} />
        </svg>
      </button>
    </motion.div>
  );
}

function Blanks({ pattern, word, setter }: { pattern: readonly (string | null)[]; word: string | null; setter: boolean }) {
  const scale = useTextScale<HTMLDivElement>();
  const display = setter && word !== null ? pattern.map((letter, index) => letter ?? word[index] ?? null) : pattern;
  return (
    <div
      ref={scale.ref}
      role="img"
      aria-label={blanksName(display)}
      style={{ "--unzoom": 1 / scale.textScale } as CSSProperties}
      className="on-paper @container mx-4 mt-1.5 flex justify-center gap-[min(10px,1.4cqw)]"
    >
      {display.map((letter, index) => (
        <span
          key={`${index}-${letter ?? "blank"}`}
          aria-hidden
          className={cn(
            "flex w-[min(34px,8.4cqw)] h-[42px] items-center justify-center border-b-[2.5px] text-center font-shout text-[length:calc(min(32px,8cqw)*var(--unzoom,1))] leading-[1.1]",
            letter
              ? setter
                ? pattern[index] !== null
                  ? "border-foreground text-foreground"
                  : "border-dashed border-muted-foreground text-muted-foreground"
                : "border-muted-foreground text-primary-ink"
              : setter
                ? "border-dashed border-muted-foreground text-muted-foreground"
                : "border-muted-foreground",
          )}
        >
          {letter}
        </span>
      ))}
    </div>
  );
}

function PetalKeys({
  guesses,
  setter,
  partnerName,
  enabled,
  onGuess,
}: {
  guesses: readonly PetalsGuess[];
  setter: boolean;
  partnerName: string;
  enabled: boolean;
  onGuess: (letter: string) => void;
}) {
  const scale = useTextScale<HTMLDivElement>();
  const focus = useRovingFocus(26, petalsStep, 0);
  const rovingKeyDown = focus.onKeyDown;
  const group = useRef<HTMLDivElement>(null);
  const onKeyDown = useMemo(
    () =>
      LETTERS.map((_, index) => (event: ReactKeyboardEvent<HTMLButtonElement>) => {
        rovingKeyDown(index)(event.nativeEvent);
        if (event.ctrlKey || event.metaKey || event.altKey || event.key.length !== 1 || !/^[a-z]$/i.test(event.key)) return;
        event.preventDefault();
        group.current?.querySelector<HTMLButtonElement>(`[data-letter="${event.key.toUpperCase()}"]`)?.focus();
      }),
    [rovingKeyDown],
  );
  const byLetter = useMemo(() => new Map(guesses.map((guess) => [guess.letter, guess])), [guesses]);
  const wrapper = {
    ref: scale.ref,
    style: { "--unzoom": 1 / scale.textScale } as CSSProperties,
    className: "keys mx-3 mt-[22px] grid grid-cols-9 gap-[5px]",
  };

  return setter ? (
    <div {...wrapper} role="list" aria-label={`${partnerName}'s letters`}>
      {LETTERS.map((letter) => (
        <ReadOnlyKey key={letter} letter={letter} guess={byLetter.get(letter)} setter />
      ))}
    </div>
  ) : (
    <div {...wrapper} ref={(element) => {
      group.current = element;
      scale.ref(element);
    }} role="group" aria-label="Letters">
      {LETTERS.map((letter, index) => (
        <LetterKey
          key={letter}
          letter={letter}
          guess={byLetter.get(letter)}
          enabled={enabled}
          tabIndex={focus.tabIndex(index)}
          buttonRef={focus.ref(index)}
          onKeyDown={onKeyDown[index] ?? (() => undefined)}
          onGuess={onGuess}
        />
      ))}
    </div>
  );
}

function KeyMark({ guessed, hit, setter }: { guessed: boolean; hit: boolean; setter: boolean }) {
  return (
    <svg aria-hidden viewBox="0 0 32 44" className="pointer-events-none absolute inset-0 h-full w-full">
      <InkPath d={KEY_RING} drawn={guessed && hit} stroke={setter ? THEM : YOU} width={2} />
      <InkPath d={KEY_STRIKE} drawn={guessed && !hit} stroke={PRINT} width={2} />
    </svg>
  );
}

const ReadOnlyKey = memo(function ReadOnlyKey({
  letter,
  guess,
  setter,
}: {
  letter: string;
  guess: PetalsGuess | undefined;
  setter: boolean;
}) {
  const guessed = guess !== undefined;
  const hit = guess?.hit === true;
  return (
    <span
      role="listitem"
      aria-label={keyName(letter, guess)}
      className={keyClass(guessed, hit, setter)}
    >
      {letter}
      <KeyMark guessed={guessed} hit={hit} setter={setter} />
    </span>
  );
});

const LetterKey = memo(function LetterKey({
  letter,
  guess,
  enabled,
  tabIndex,
  buttonRef,
  onKeyDown,
  onGuess,
}: {
  letter: string;
  guess: PetalsGuess | undefined;
  enabled: boolean;
  tabIndex: 0 | -1;
  buttonRef: (element: HTMLElement | SVGElement | null) => void;
  onKeyDown: (event: ReactKeyboardEvent<HTMLButtonElement>) => void;
  onGuess: (letter: string) => void;
}) {
  const guessed = guess !== undefined;
  const hit = guess?.hit === true;
  return (
    <button
      ref={buttonRef}
      type="button"
      aria-label={keyName(letter, guess)}
      aria-disabled={!enabled || guessed}
      tabIndex={tabIndex}
      data-letter={letter}
      onKeyDown={onKeyDown}
      onClick={() => {
        if (enabled && !guessed) onGuess(letter);
      }}
      className={keyClass(guessed, hit, false)}
    >
      {letter}
      <KeyMark guessed={guessed} hit={hit} setter={false} />
    </button>
  );
});

function keyClass(guessed: boolean, hit: boolean, setter: boolean): string {
  return cn(
    "on-paper bg-paper soft-shadow relative flex h-11 min-w-0 items-center justify-center rounded-[5px] font-title text-[length:calc(15px*var(--unzoom,1))] text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
    guessed && hit && (setter ? "text-foreground" : "text-primary-ink"),
    guessed && !hit && "bg-muted text-muted-foreground",
  );
}

function WordStrip({ run }: { run: PetalsRun }) {
  const scale = useTextScale<HTMLDivElement>();
  const word = run.word;
  const pattern = run.pattern;
  if (word === null || pattern === null) return null;
  const finder = run.setter === "me" ? THEM : YOU;
  return (
    <div
      ref={scale.ref}
      role="img"
      aria-label={`The word was ${word}`}
      style={{ "--unzoom": 1 / scale.textScale } as CSSProperties}
      className="@container mx-4 mt-5 flex justify-center gap-[min(6px,1.2cqw)]"
    >
      {[...word].map((letter, index) => {
        const found = pattern[index] !== null;
        return (
          <span
            key={`${index}-${letter}`}
            aria-hidden
            className={cn(
              "on-paper bg-paper soft-shadow relative flex h-[42px] w-[min(34px,8.4cqw)] items-center justify-center rounded-[5px] font-shout text-[length:calc(min(28px,7cqw)*var(--unzoom,1))]",
              !found && "text-muted-foreground",
            )}
          >
            {letter}
            <svg aria-hidden viewBox="0 0 32 44" className="pointer-events-none absolute inset-0 h-full w-full">
              <InkPath d={KEY_RING} drawn={found} stroke={finder} width={2} />
            </svg>
          </span>
        );
      })}
    </div>
  );
}
