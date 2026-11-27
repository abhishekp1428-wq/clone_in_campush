import type { MomentText } from "@/lib/activities";
import type { RoughSketchRun, SketchGuess, SketchStroke } from "@/types";

export const REPLAY_GAP_MS = 400;
export const DRAW_PROMPT = "Draw it. Sixty seconds from your first line.";
export const INK_OUT = "That's all the ink.";
export const TIME_UP = "Time's up. Send it when you're ready.";
export const TEN_SECONDS = "10 seconds left.";

export interface ReplayStep {
  delay: number;
  duration: number;
}

export function replayPlan(strokes: readonly SketchStroke[]): ReplayStep[] {
  const plan: ReplayStep[] = [];
  let previous: SketchStroke | undefined;
  for (const stroke of strokes) {
    const first = stroke.points[0];
    const last = stroke.points.at(-1);
    if (!first || !last) continue;
    const duration = Math.max(80, last[2] - first[2]);
    const gap = previous ? Math.min(REPLAY_GAP_MS, Math.max(0, first[2] - (previous.points.at(-1)?.[2] ?? first[2]))) : 0;
    const previousStep = plan.at(-1);
    plan.push({ delay: previousStep ? previousStep.delay + previousStep.duration + gap : 0, duration });
    previous = stroke;
  }
  return plan;
}

export function strokePath(points: readonly (readonly [number, number, number])[]): string {
  const first = points[0];
  if (!first) return "";
  if (points.length === 1) return `M${first[0]} ${first[1]}h0.1`;
  return points.slice(1).reduce((path, point) => `${path}L${point[0]} ${point[1]}`, `M${first[0]} ${first[1]}`);
}

export function sentenceWord(word: string): string {
  const acronym = /^([A-Z]{2,})(?=\s)/.exec(word);
  const initialism = acronym?.[1];
  return initialism ? `${initialism}${word.slice(initialism.length).toLowerCase()}` : word.toLowerCase();
}

export function secondsAside(seconds: number): string {
  return `${Math.max(0, seconds)}s`;
}

export function guessesLeftLine(left: number): string {
  const count = Math.max(0, left);
  return `${count} ${count === 1 ? "guess" : "guesses"} left`;
}

export function sentLine(partnerName: string): string {
  return `${partnerName} sent the drawing.`;
}

export interface SketchWaitLine {
  heading: string;
  detail: string;
}

export function sketchWaitLine(
  run: RoughSketchRun,
  { partnerName, live, left }: { partnerName: string; live: boolean; left: boolean },
): SketchWaitLine {
  if (left) return { heading: `${partnerName} stepped away.`, detail: "The game is saved." };
  if (run.drawer === "me") {
    if (live) return { heading: `${partnerName} is guessing…`, detail: "" };
    return { heading: "Sent.", detail: `${partnerName} guesses whenever they're next here.` };
  }
  if (live) return { heading: `${partnerName} is drawing…`, detail: "" };
  return { heading: `${partnerName} hasn't drawn yet.`, detail: "You guess once they send it." };
}

export function drawingName(run: RoughSketchRun, partnerName: string): string {
  const mine = run.drawer === "me";
  const owner = mine ? "Your drawing" : `${partnerName}'s drawing`;
  if (run.status === "completed" && !run.ended && run.word !== null) {
    return `${owner} of ${sentenceWord(run.word)}`;
  }
  return owner;
}

export function sketchGuessLine(guess: SketchGuess, drawer: boolean, left: number, partnerName: string): string {
  if (drawer) return guess.right ? `${partnerName} got it.` : `${partnerName} guessed ${guess.text}. Not it.`;
  if (guess.right) return "You got it.";
  if (left === 2) return "Not it. Two guesses left.";
  if (left === 1) return "Not it. One guess left.";
  return "Not it.";
}

export interface SketchFinish {
  heading: string;
  stubTitle: string;
  stubLine: string;
}

export function sketchFinish(run: RoughSketchRun, partnerName: string): SketchFinish | null {
  if (run.ended || run.status !== "completed" || run.guessed === null || run.word === null) return null;
  const viewerGuessed = run.drawer === "them";
  if (run.guessed) {
    const count = run.guesses.length;
    return {
      heading: viewerGuessed ? "You got it." : `${partnerName} got it.`,
      stubTitle: "Got it",
      stubLine: `Rough Sketch · ${run.word} in\u00a0${count}\u00a0${count === 1 ? "guess" : "guesses"}`,
    };
  }
  return {
    heading: `The word was ${sentenceWord(run.word)}.`,
    stubTitle: "Not this time",
    stubLine: `Rough Sketch · ${run.word}`,
  };
}

export function sketchMoment(run: RoughSketchRun, partnerName: string): MomentText {
  if (run.status !== "completed" || run.ended || run.word === null || run.guessed === null) {
    return { title: "You played Rough Sketch together.", detail: "Played together" };
  }
  if (run.guessed) {
    const guesser = run.drawer === "them" ? "You" : partnerName;
    const count = run.guesses.length;
    return {
      title: `${guesser} guessed ${sentenceWord(run.word)}`,
      detail: count === 1 ? "First guess" : `In ${count} guesses`,
    };
  }
  return { title: `${run.word} went unguessed`, detail: "Three guesses, not this time" };
}
