import { motion, useReducedMotion } from "framer-motion";
import { Delete, X } from "lucide-react";
import { type FormEvent, type ReactNode, useRef, useState } from "react";
import { GameShell } from "@/components/duo/games/GameShell";
import { ACTIVITIES } from "@/config/activities";
import { finishHeading, scoredFinish } from "@/lib/games/results";
import { INK, LIFT } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { starterFor } from "@/state/duo/activities";
import type { WordPlay, WordRound } from "@/types";
import { useLeave, useTalk } from "./gameHooks";
import { GAME_ENDED, GameFinish, PILL, Problem, RunOpening } from "./gameParts";
import { type RoundSample, useRoundClock } from "./roundClock";
import { RoundTimer } from "./RoundTimer";
import { ScoreTotals } from "./ScoreTotals";
import type { ActivityScreenProps } from "./types";
import { useRun } from "./useRun";

const KIND = "word_battle";
const TILE =
  "grid h-12 w-10 place-items-center rounded-lg bg-paper font-shout text-[1.35rem] text-ink card-shadow on-paper tap disabled:opacity-30";
const MAX_WORDS = 40;

type Phase = "ready" | "playing" | "reveal" | "sealed" | "allIn" | "finish" | "ended";

/** Whether the rack's letters can make the word (each letter used once). */
function usesRack(word: string, rack: readonly string[]): boolean {
  const left = rack.map((letter) => letter.toLowerCase());
  for (const letter of word) {
    const at = left.indexOf(letter);
    if (at === -1) return false;
    left.splice(at, 1);
  }
  return true;
}

/**
 * Word Battle: three racks of seven letters, each on your own clock. Make as many
 * words of three letters or more as you can in 45 seconds; the server keeps the
 * real ones, and longer words score more. Your words show beside theirs once you
 * have both played the rack.
 */
export function WordBattle({ duo, partner, presence, onClose, onTalk, unseen }: ActivityScreenProps) {
  const info = ACTIVITIES[KIND];
  const reduce = useReducedMotion() === true;
  const talkWith = useTalk(duo.id, onTalk);
  const { run, error, limit, busy, answer, end, restart } = useRun(duo, KIND, { unseen });
  const leave = useLeave(end, onClose);
  const [opened, setOpened] = useState<string | null>(null);
  const [seen, setSeen] = useState(0);
  const [sample, setSample] = useState<RoundSample | null>(null);
  const [draft, setDraft] = useState<{ key: string | null; word: string; words: string[] }>({
    key: null,
    word: "",
    words: [],
  });
  const sending = useRef(false);

  if (run && run.id !== opened) {
    setOpened(run.id);
    const over = run.status === "completed";
    setSeen(over || run.openRound !== null ? run.rounds.length : Math.max(0, run.rounds.length - 1));
    setSample(null);
  }

  const over = run?.status === "completed";
  const playing = run !== undefined && !over && run.openRound !== null;
  const key = playing ? `${run.id}:${run.openRound}` : null;
  const totalMs = (run?.seconds ?? 45) * 1000;
  if (key !== null && draft.key !== key) setDraft({ key, word: "", words: [] });
  const words = draft.key === key ? draft.words : [];
  const word = draft.key === key ? draft.word : "";

  function handIn(): boolean {
    if (!run || key === null || run.openRound === null || sending.current) return false;
    sending.current = true;
    const list = word.length >= 3 && !words.includes(word) ? [...words, word] : words;
    void answer(`r${run.openRound}`, { type: "words", words: list.slice(0, MAX_WORDS) }).finally(() => {
      sending.current = false;
    });
    return true;
  }

  const clock = useRoundClock({
    round: key,
    openedAt: run?.openedAt ?? null,
    sample,
    totalMs,
    busy,
    onExpire: handIn,
  });

  const shell = (children: ReactNode) => (
    <GameShell
      title={info.title}
      kind={KIND}
      partner={partner}
      presence={presence}
      onClose={onClose}
      menu={run && !over ? { onEnd: leave } : undefined}
    >
      {children}
    </GameShell>
  );

  if (!run) return shell(<RunOpening error={error} limit={limit} onRetry={restart} />);

  const rounds = run.rounds;
  const handedIn = rounds.length + run.sealed.length;
  const current = !playing && rounds.length > seen ? seen + 1 : null;
  const phase: Phase =
    over && run.ended
      ? "ended"
      : playing
        ? "playing"
        : current !== null
          ? "reveal"
          : over
            ? "finish"
            : run.sealed.length > 0
              ? handedIn >= run.roundsTotal
                ? "allIn"
                : "sealed"
              : "ready";

  const openNext = async () => {
    const n = handedIn + 1;
    if (over || playing || n > run.roundsTotal || sending.current || busy) return;
    sending.current = true;
    const sent = Date.now();
    try {
      const next = await answer(`r${n}-open`, { type: "open" });
      if (!next) return;
      setSample({ key: `${run.id}:${n}`, deadline: (sent + Date.now()) / 2 + totalMs });
      if (current !== null) setSeen((was) => Math.max(was, current));
    } finally {
      sending.current = false;
    }
  };

  const nextButton = (label: string) => (
    <button type="button" onClick={() => void openNext()} disabled={busy} className={cn(PILL, "bg-primary text-ink tap disabled:opacity-45")}>
      {label}
    </button>
  );

  let body: ReactNode;
  let announcement = "";
  if (phase === "finish" || phase === "ended") {
    announcement = phase === "ended" ? GAME_ENDED : run.winner ? finishHeading(run.winner, partner.name) : "";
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
        <ScoreTotals totals={run.totals} partnerName={partner.name} />
      </GameFinish>
    );
  } else if (phase === "playing" && run.openRack) {
    const rack = run.openRack;
    const locked = busy || clock.expired;
    const setWord = (next: string) => setDraft({ key, words, word: next.toLowerCase().replace(/[^a-z]/g, "").slice(0, 7) });
    const add = (event?: FormEvent) => {
      event?.preventDefault();
      if (locked || word.length < 3 || words.includes(word) || words.length >= MAX_WORDS) return;
      setDraft({ key, word: "", words: [...words, word] });
    };
    // Tiles the word in progress already uses are spent.
    const spent = new Set<number>();
    for (const letter of word) {
      const at = rack.findIndex((tile, i) => tile.toLowerCase() === letter && !spent.has(i));
      if (at !== -1) spent.add(at);
    }
    announcement = `Rack ${run.openRound}. The letters are ${rack.join(" ")}.`;
    body = (
      <motion.div
        key={key}
        initial={reduce ? false : { opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ ...LIFT, opacity: INK }}
        className="flex flex-1 flex-col"
      >
        <p className="mt-2 text-center font-title text-[0.8125rem] text-muted-foreground">{`Rack ${run.openRound} of ${run.roundsTotal}`}</p>
        <RoundTimer deadline={clock.deadline} seconds={clock.seconds} totalMs={totalMs} reduce={reduce} />
        <div role="group" aria-label="Your letters" className="mx-auto mt-5 flex gap-1.5">
          {rack.map((letter, i) => (
            <button
              key={`${letter}-${i}`}
              type="button"
              aria-label={letter}
              disabled={locked || spent.has(i) || word.length >= 7}
              onClick={() => setWord(word + letter.toLowerCase())}
              className={TILE}
            >
              {letter}
            </button>
          ))}
        </div>
        <form onSubmit={add} className="mx-4 mt-4 flex items-center gap-2">
          <label className="sr-only" htmlFor={`${key}-word`}>
            Your word
          </label>
          <input
            id={`${key}-word`}
            value={word}
            onChange={(event) => setWord(event.target.value)}
            readOnly={locked}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="Tap letters or type"
            className={cn(
              "min-h-12 min-w-0 flex-1 rounded-2xl bg-card px-4 font-shout text-[1.2rem] uppercase tracking-wider ring-1 ring-inset ring-border",
              word && !usesRack(word, rack) && "ring-destructive",
            )}
          />
          <button
            type="button"
            aria-label="Delete a letter"
            onClick={() => setWord(word.slice(0, -1))}
            disabled={locked || word === ""}
            className="grid h-12 w-12 place-items-center rounded-full ring-1 ring-inset ring-border tap disabled:opacity-40"
          >
            <Delete className="h-5 w-5" aria-hidden />
          </button>
          <button
            type="submit"
            disabled={locked || word.length < 3 || words.includes(word) || !usesRack(word, rack)}
            className="h-12 rounded-full bg-primary px-5 font-title text-ink tap disabled:opacity-45"
          >
            Add
          </button>
        </form>
        <ul aria-label="Your words" className="mx-4 mt-3 flex flex-wrap gap-2">
          {words.map((made) => (
            <li key={made} className="flex items-center gap-1 rounded-full bg-card py-1 pl-3 pr-1 font-title uppercase ring-1 ring-inset ring-border">
              {made}
              <button
                type="button"
                aria-label={`Take out ${made}`}
                disabled={locked}
                onClick={() => setDraft({ key, word, words: words.filter((w) => w !== made) })}
                className="grid h-8 w-8 place-items-center rounded-full"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
        <div className="mt-auto px-4 pt-6">
          <Problem error={error} />
          <button type="button" onClick={() => handIn()} disabled={busy} className={cn(PILL, "bg-primary text-ink tap disabled:opacity-45")}>
            {words.length === 0 ? "Hand it in" : `Hand in ${words.length} ${words.length === 1 ? "word" : "words"}`}
          </button>
        </div>
      </motion.div>
    );
  } else if (phase === "reveal" && current !== null) {
    const round = rounds[current - 1] as WordRound;
    const another = rounds.length > current;
    announcement = `Rack ${current}. You scored ${round.minePoints}, ${partner.name} ${round.theirsPoints}. The word was ${round.best}.`;
    body = (
      <>
        <p className="mt-2 text-center font-title text-[0.8125rem] text-muted-foreground">{`Rack ${current} of ${run.roundsTotal}`}</p>
        <h1 className="mx-5 mt-3 text-center font-display text-[2rem] leading-none text-primary-ink">{round.best}</h1>
        <p className="text-center text-[0.875rem] text-muted-foreground">all seven letters</p>
        <div className="mx-4 mt-5 grid grid-cols-2 gap-3">
          <Plays title="You" plays={round.mine} points={round.minePoints} mine />
          <Plays title={partner.name} plays={round.theirs} points={round.theirsPoints} />
        </div>
        <div className="mt-auto px-4 pt-6">
          <Problem error={error} />
          {another || over ? (
            <button type="button" onClick={() => setSeen(current)} className={cn(PILL, "bg-primary text-ink tap")}>
              {another ? `See rack ${current + 1}` : "See how it went"}
            </button>
          ) : handedIn < run.roundsTotal ? (
            nextButton("Next rack")
          ) : (
            <p className="text-center text-muted-foreground">{`All in. Waiting for ${partner.name}.`}</p>
          )}
        </div>
      </>
    );
  } else if (phase === "sealed" || phase === "allIn") {
    const latest = run.sealedPlays[run.sealedPlays.length - 1] ?? [];
    body = (
      <>
        <div className="m-auto px-8 text-center">
          <p className="font-display text-[1.6rem] leading-tight">
            {latest.length === 0 ? "No words counted." : `${latest.length} ${latest.length === 1 ? "word" : "words"} counted.`}
          </p>
          <p className="mt-2 text-muted-foreground">
            {phase === "sealed"
              ? `You'll see ${partner.name}'s once they've played this rack.`
              : `All ${run.roundsTotal} in. Waiting for ${partner.name}.`}
          </p>
        </div>
        <div className="mt-auto px-4 pt-6">
          <Problem error={error} />
          {phase === "sealed" && nextButton("Next rack")}
        </div>
      </>
    );
  } else {
    const n = handedIn + 1;
    body = (
      <>
        <h1 className="mx-5 mt-12 text-balance text-center font-display text-[2.3rem] leading-[1.05]">{`Rack ${n} of ${run.roundsTotal}`}</h1>
        <p className="mx-5 mt-2 text-center text-[0.969rem] text-muted-foreground">
          {`${run.seconds} seconds start when you see the letters. Longer words score more.`}
        </p>
        {run.partnerAnswered.includes(n) && (
          <p className="mx-5 mt-1 text-center text-[0.969rem] text-muted-foreground">{`${partner.name} has played it.`}</p>
        )}
        <div className="mt-auto px-4 pt-6">
          <Problem error={error} />
          {nextButton(n === 1 ? "Show the letters" : "Next rack")}
        </div>
      </>
    );
  }

  return shell(
    <div className="flex flex-1 flex-col">
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
      {body}
    </div>,
  );
}

function Plays({ title, plays, points, mine = false }: { title: string; plays: WordPlay[]; points: number; mine?: boolean }) {
  return (
    <section className="min-w-0 rounded-2xl bg-paper p-3 text-ink card-shadow on-paper">
      <h2 className={cn("truncate font-title text-[0.9375rem]", mine && "text-primary-ink")}>{`${title} · ${points}`}</h2>
      {plays.length === 0 ? (
        <p className="mt-1 text-[0.875rem] text-muted-foreground">No words</p>
      ) : (
        <ul className="mt-1 space-y-0.5 text-[0.9375rem]">
          {plays.map((play) => (
            <li key={play.word} className="flex justify-between gap-2 uppercase">
              <span className="truncate">{play.word}</span>
              <span className="tabular-nums text-muted-foreground">{play.points}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

