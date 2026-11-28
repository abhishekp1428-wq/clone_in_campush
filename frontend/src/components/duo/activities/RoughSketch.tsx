import { useReducedMotion } from "framer-motion";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SketchPad, SketchView } from "@/components/duo/games/boards/SketchPad";
import { GameLoading, GameShell } from "@/components/duo/games/GameShell";
import { ACTIVITIES } from "@/config/activities";
import { ROUGH_SKETCH_DRAW_SECONDS, ROUGH_SKETCH_GUESSES, ROUGH_SKETCH_MAX_POINTS } from "@/data/duoActivities";
import { cn } from "@/lib/utils";
import { GameFinish, GAME_ENDED, PILL, Problem, RunOpening, WRAP_WORDS } from "./gameParts";
import { useLeave, useOneAtATime, useTalk } from "./gameHooks";
import { useSteppedAway } from "./useTurnMove";
import { useRun } from "./useRun";
import { starterFor } from "@/state/duo/activities";
import { drawingName, DRAW_PROMPT, guessesLeftLine, INK_OUT, secondsAside, sentLine, sketchFinish, sketchGuessLine, sketchWaitLine, TEN_SECONDS, TIME_UP } from "@/lib/games/sketch";
import type { RoughSketchRun, SketchStroke } from "@/types";
import type { ActivityScreenProps } from "./types";

const KIND = "rough_sketch";
const MS_PER_SECOND = 1000;

export function RoughSketch({ duo, partner, presence, live, onClose, onTalk, unseen }: ActivityScreenProps) {
  const { run, error, limit, busy, answer, end, refresh, restart } = useRun(duo, KIND, { unseen });
  const reduce = useReducedMotion();
  const talk = useTalk(duo.id, onTalk);
  const leave = useLeave(end, onClose);
  const once = useOneAtATime();
  const left = useSteppedAway(live, run?.id);
  const [draft, setDraft] = useState<readonly SketchStroke[]>([]);
  const draftRef = useRef<readonly SketchStroke[]>([]);
  const [firstTouch, setFirstTouch] = useState<number | null>(null);
  const [clockNow, setClockNow] = useState(0);
  const [stopLine, setStopLine] = useState<string | null>(null);
  const [replay, setReplay] = useState(false);
  const [replayKey, setReplayKey] = useState(0);
  const [announcement, setAnnouncement] = useState("");
  const [guessDraft, setGuessDraft] = useState<{ key: string; text: string }>({ key: "", text: "" });
  const [loadedDrawing, setLoadedDrawing] = useState<{ id: string; strokes: readonly SketchStroke[] } | null>(null);
  const [openingDrawing, setOpeningDrawing] = useState<{ id: string; failed: boolean } | null>(null);
  const refreshTried = useRef(new Set<string>());
  const previousRun = useRef<RoughSketchRun | null>(null);
  const previousStrokeCount = useRef<{ id: string; count: number } | null>(null);
  const announcedTen = useRef(false);

  const displayedStrokes = useMemo(() => {
    if (!run) return null;
    if (run.strokes !== null) return run.strokes;
    return loadedDrawing?.id === run.id ? loadedDrawing.strokes : null;
  }, [loadedDrawing, run]);

  useEffect(() => {
    if (!run || run.ended || !run.hasDrawing || run.strokes !== null || loadedDrawing?.id === run.id) return;
    if (refreshTried.current.has(run.id)) return;
    refreshTried.current.add(run.id);
    const runId = run.id;
    setOpeningDrawing({ id: runId, failed: false });
    void refresh().then((next) => {
      if (next?.strokes !== null && next?.strokes !== undefined) {
        setLoadedDrawing({ id: runId, strokes: next.strokes });
        setOpeningDrawing(null);
      } else {
        setOpeningDrawing({ id: runId, failed: true });
      }
    });
  }, [loadedDrawing?.id, refresh, run, run?.hasDrawing, run?.id, run?.strokes]);

  const retryDrawing = useCallback(() => {
    if (!run) return;
    const runId = run.id;
    setOpeningDrawing({ id: runId, failed: false });
    void refresh().then((next) => {
      if (next?.strokes !== null && next?.strokes !== undefined) {
        setLoadedDrawing({ id: runId, strokes: next.strokes });
        setOpeningDrawing(null);
      } else {
        setOpeningDrawing({ id: runId, failed: true });
      }
    });
  }, [refresh, run]);

  const changeDraft = useCallback((strokes: readonly SketchStroke[]) => {
    draftRef.current = strokes;
    setDraft(strokes);
    const pointCount = strokes.reduce((count, stroke) => count + stroke.points.length, 0);
    if (pointCount >= ROUGH_SKETCH_MAX_POINTS) setStopLine(INK_OUT);
  }, []);

  const startDrawingClock = useCallback((at: number | null) => {
    setFirstTouch(at);
    setClockNow(at ?? 0);
    setStopLine(null);
    announcedTen.current = false;
    if (at === null) {
      draftRef.current = [];
      setDraft([]);
    }
  }, []);

  useEffect(() => {
    if (firstTouch === null || stopLine !== null) return;
    const interval = window.setInterval(() => {
      const now = performance.now();
      setClockNow(now);
      if (now - firstTouch >= ROUGH_SKETCH_DRAW_SECONDS * MS_PER_SECOND) setStopLine(TIME_UP);
    }, MS_PER_SECOND);
    return () => window.clearInterval(interval);
  }, [firstTouch, stopLine]);

  const elapsed = firstTouch === null ? 0 : Math.max(0, clockNow - firstTouch);
  const remaining = firstTouch === null ? ROUGH_SKETCH_DRAW_SECONDS : Math.max(0, Math.ceil((ROUGH_SKETCH_DRAW_SECONDS * MS_PER_SECOND - elapsed) / MS_PER_SECOND));

  useEffect(() => {
    if (firstTouch !== null && remaining === 10 && !announcedTen.current) {
      announcedTen.current = true;
      setAnnouncement(TEN_SECONDS);
    }
  }, [firstTouch, remaining]);

  useEffect(() => {
    if (!stopLine) return;
    setAnnouncement(stopLine);
  }, [stopLine]);

  useEffect(() => {
    if (!run) {
      previousRun.current = null;
      previousStrokeCount.current = null;
      return;
    }
    const before = previousRun.current;
    const currentCount = displayedStrokes?.length ?? 0;
    if (!before || before.id !== run.id) {
      draftRef.current = [];
      setDraft([]);
      setFirstTouch(null);
      setClockNow(0);
      setStopLine(null);
      setGuessDraft({ key: `${run.id}:0`, text: "" });
      announcedTen.current = false;
      previousRun.current = run;
      previousStrokeCount.current = { id: run.id, count: currentCount };
      setReplay(false);
      setAnnouncement("");
      return;
    }

    const oldCount = previousStrokeCount.current?.id === run.id ? previousStrokeCount.current.count : 0;
    if (displayedStrokes && run.strokes !== null && currentCount > oldCount && run.status === "inProgress" && run.guesses.length === 0) {
      setReplay(true);
    }
    if (run.guesses.length > before.guesses.length) {
      const latest = run.guesses.at(-1);
      if (latest) {
        const finish = run.status === "completed" ? sketchFinish(run, partner.name) : null;
        const guessLine = sketchGuessLine(latest, run.drawer === "me", ROUGH_SKETCH_GUESSES - run.guesses.length, partner.name);
        setAnnouncement(finish ? `${guessLine} ${finish.heading}` : guessLine);
      }
      if (run.guesses.length > 0) setReplay(false);
    } else if (run.status === "completed" && before.status !== "completed") {
      const finish = sketchFinish(run, partner.name);
      if (finish) setAnnouncement(finish.heading);
      setReplay(false);
    } else if (run.ended && !before.ended) {
      setAnnouncement(GAME_ENDED);
      setReplay(false);
    } else if (!before.hasDrawing && run.hasDrawing && run.drawer === "them") {
      setAnnouncement(sentLine(partner.name));
    }
    if (run.guesses.length > 0) setReplay(false);
    previousRun.current = run;
    previousStrokeCount.current = { id: run.id, count: currentCount };
  }, [displayedStrokes, partner.name, run]);

  const onReplayEnd = useCallback(() => setReplay(false), []);
  const skipReplay = useCallback(() => setReplay(false), []);
  const playAgain = useCallback(() => {
    setReplay(true);
    setReplayKey((key) => key + 1);
  }, []);

  const sendDrawing = useCallback(async () => {
    if (!run || run.drawer !== "me" || run.hasDrawing || draftRef.current.length === 0 || busy) return;
    const strokes = draftRef.current.map((stroke) => ({ points: stroke.points.map((point) => [...point] as [number, number, number]) }));
    await once(() => answer("sketch", { type: "sketch", strokes }, run.id));
  }, [answer, busy, once, run]);

  const guessKey = run ? `${run.id}:${run.guesses.length}` : "";
  const guessText = guessDraft.key === guessKey ? guessDraft.text : "";
  const sendGuess = useCallback(async () => {
    if (!run || run.drawer !== "them" || run.turn !== "me" || busy) return;
    const text = guessDraft.key === `${run.id}:${run.guesses.length}` ? guessDraft.text.trim() : "";
    if (!text) return;
    await once(async () => {
      const next = await answer(`g${run.guesses.length + 1}`, { type: "word_guess", text });
      if (next) setGuessDraft({ key: `${run.id}:${run.guesses.length + 1}`, text: "" });
    });
  }, [answer, busy, guessDraft, once, run]);

  if (!run) {
    return (
      <GameShell title={ACTIVITIES[KIND].title} kind={KIND} partner={partner} presence={presence} onClose={onClose}>
        <RunOpening error={error} limit={limit} onRetry={restart} />
      </GameShell>
    );
  }

  const errorView = openingDrawing?.id === run.id && openingDrawing.failed ? error ?? "The drawing couldn't be opened." : error;
  // An ended run shows no drawing (GameFinish leaves it out), so it never waits for one.
  const needsDrawing = run.hasDrawing && displayedStrokes === null && !run.ended;
  // Every phase before the finish, waiting on the other person too, so a game nobody comes back to can be ended.
  const menu = run.status !== "completed" && !run.ended ? { onEnd: leave } : undefined;
  const finish = sketchFinish(run, partner.name);
  const gameFinish = run.ended || run.status === "completed";
  const guesser = run.drawer === "them";
  const wait = sketchWaitLine(run, { partnerName: partner.name, live, left });
  const guessesLeft = ROUGH_SKETCH_GUESSES - run.guesses.length;
  const wordHeading = run.drawer === "me" ? run.word : undefined;
  const loaded = displayedStrokes ?? [];
  const lineForLatestGuess = run.guesses.length > 0
    ? sketchGuessLine(run.guesses[run.guesses.length - 1]!, run.drawer === "me", guessesLeft, partner.name)
    : "";
  const aside = run.status === "inProgress" && run.drawer === "me" && !run.hasDrawing ? secondsAside(remaining) : undefined;

  return (
    <GameShell
      title={ACTIVITIES[KIND].title}
      kind={KIND}
      partner={partner}
      presence={presence}
      onClose={onClose}
      menu={menu}
      aside={aside}
    >
      <p className="sr-only" aria-live="polite" aria-atomic="true">{run.ended ? GAME_ENDED : announcement}</p>

      {needsDrawing ? (
        <div className="flex flex-1 flex-col">
          <Problem error={errorView} />
          {openingDrawing?.id === run.id && openingDrawing.failed ? (
            <div className="m-auto flex flex-col items-center px-8 text-center">
              <button type="button" onClick={retryDrawing} className="min-h-11 rounded-full px-5 text-sm font-semibold ring-1 ring-inset ring-border">
                Try again
              </button>
            </div>
          ) : (
            <GameLoading label="Opening the drawing…" />
          )}
        </div>
      ) : gameFinish ? (
        <GameFinish
          finish={finish}
          runId={run.id}
          at={run.completedAt ?? run.updatedAt}
          error={errorView}
          reduce={reduce ?? false}
          onAgain={restart}
          onTalk={() => talk(starterFor(run, partner.name))}
          onDone={onClose}
        >
          {run.hasDrawing && !needsDrawing && (
            <div className="mt-4 flex flex-col items-center">
              <SketchView
                strokes={loaded}
                pen={guesser ? "THEM" : "YOU"}
                replay={false}
                onReplayEnd={onReplayEnd}
                label={drawingName(run, partner.name)}
                className="w-[min(240px,calc(100%-2rem))] -rotate-[0.6deg] rounded-[0.5rem] bg-paper card-shadow"
              />
              {run.word && <p className="mt-2 text-center font-title text-[1.125rem]">{run.word}</p>}
            </div>
          )}
        </GameFinish>
      ) : run.drawer === "me" && !run.hasDrawing ? (
        <div className="flex flex-1 flex-col">
          <h1 className={cn("mx-5 mt-[26px] text-balance text-center font-display text-[clamp(28px,10vw,2.3rem)] leading-[1.05]", WRAP_WORDS)}>
            {wordHeading}
          </h1>
          <p className="mt-2 text-center text-[0.969rem] text-muted-foreground">{DRAW_PROMPT}</p>
          <div className="flex flex-1 flex-col justify-center">
            <div className="flex flex-wrap gap-2 px-4">
              <SketchPad onChange={changeDraft} onStart={startDrawingClock} disabled={busy || run.ended || run.hasDrawing} />
              <button
                type="button"
                onClick={() => void sendDrawing()}
                disabled={draft.length === 0 || busy}
                className={cn(PILL, "w-auto flex-auto whitespace-nowrap bg-primary px-4 text-ink tap disabled:opacity-45")}
              >
                Send it
              </button>
            </div>
            <Problem error={errorView} />
          </div>
        </div>
      ) : run.drawer === "me" ? (
        <div className="flex flex-1 flex-col">
          <SketchView
            key={`${run.id}:${replayKey}`}
            strokes={loaded}
            pen="YOU"
            replay={false}
            onReplayEnd={onReplayEnd}
            label={drawingName(run, partner.name)}
            className="mx-auto mt-5 w-[min(358px,calc(100%-2rem))] -rotate-[0.6deg] rounded-[0.5rem] bg-paper card-shadow"
          />
          {run.guesses.length > 0 && <GuessList run={run} lineForLatestGuess={lineForLatestGuess} />}
          <WaitMessage wait={wait} />
          <Problem error={errorView} />
        </div>
      ) : !run.hasDrawing ? (
        <div className="flex flex-1 flex-col">
          <WaitMessage wait={wait} />
          <Problem error={errorView} />
        </div>
      ) : (
        <div className="flex flex-1 flex-col">
          <SketchView
            key={`${run.id}:${replayKey}`}
            strokes={loaded}
            pen="THEM"
            replay={replay}
            onReplayEnd={onReplayEnd}
            label={drawingName(run, partner.name)}
            className="mx-auto mt-5 w-[min(358px,calc(100%-2rem))] -rotate-[0.6deg] rounded-[0.5rem] bg-paper card-shadow"
          />
          {!reduce && run.guesses.length === 0 && replay && (
            <button type="button" onClick={skipReplay} className="mx-auto mt-3 min-h-11 rounded-full px-5 font-title ring-1 ring-inset ring-border">
              Skip
            </button>
          )}
          {!reduce && run.guesses.length > 0 && (
            <button type="button" onClick={playAgain} className="mx-auto mt-3 min-h-11 rounded-full px-5 font-title ring-1 ring-inset ring-border">
              Watch it again
            </button>
          )}
          <GuessList run={run} lineForLatestGuess={lineForLatestGuess} />
          <p className="mt-2 text-center text-[0.969rem] text-muted-foreground">{guessesLeftLine(guessesLeft)}</p>
          <form
            className="mx-4 mt-4 flex flex-col gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void sendGuess();
            }}
          >
            <input
              aria-label="Your guess"
              placeholder="Your guess"
              maxLength={40}
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="send"
              value={guessText}
              onChange={(event) => setGuessDraft({ key: guessKey, text: event.currentTarget.value })}
              className="field-paper min-h-12 w-full rounded-full px-[18px] text-[1rem] font-semibold"
            />
            <button type="submit" disabled={!guessText.trim() || busy || run.turn !== "me"} className={cn(PILL, "bg-primary text-ink tap disabled:opacity-45")}>
              Guess
            </button>
          </form>
          <Problem error={errorView} />
        </div>
      )}
    </GameShell>
  );
}

function WaitMessage({ wait }: { wait: { heading: string; detail: string } }) {
  return (
    <div className="m-auto px-6 text-center">
      <p className="font-title text-[1.125rem]">{wait.heading}</p>
      {wait.detail && <p className="mt-1 text-[0.969rem] text-muted-foreground">{wait.detail}</p>}
    </div>
  );
}

function GuessList({ run, lineForLatestGuess }: { run: RoughSketchRun; lineForLatestGuess: string }) {
  if (run.guesses.length === 0) return null;
  return (
    <>
      <ol aria-label="Guesses" className="mx-5 mt-3 flex flex-col gap-1 text-center text-[0.9375rem]">
        {run.guesses.map((guess, index) => (
          <li key={`${index}:${guess.text}`} className={cn(run.drawer === "me" ? "text-foreground" : "text-primary-ink", !guess.right && "line-through")}>
            {guess.text}
          </li>
        ))}
      </ol>
      <p className="sr-only">{lineForLatestGuess}</p>
    </>
  );
}
