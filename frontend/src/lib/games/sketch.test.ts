import { describe, expect, it } from "vitest";
import type { RoughSketchRun, SketchStroke } from "@/types";
import {
  DRAW_PROMPT,
  INK_OUT,
  REPLAY_GAP_MS,
  TEN_SECONDS,
  TIME_UP,
  drawingName,
  guessesLeftLine,
  replayPlan,
  secondsAside,
  sentenceWord,
  sentLine,
  sketchFinish,
  sketchGuessLine,
  sketchMoment,
  sketchWaitLine,
  strokePath,
} from "./sketch";

const BASE: RoughSketchRun = {
  id: "sketch-1",
  kind: "rough_sketch",
  status: "inProgress",
  startedBy: "me",
  startedAt: 1,
  updatedAt: 1,
  completedAt: null,
  ended: false,
  version: 1,
  moment: null,
  drawer: "me",
  word: "Samosa",
  hasDrawing: true,
  strokes: [{ points: [[0, 0, 0], [10, 20, 500]] }],
  guesses: [],
  turn: "them",
  guessed: null,
};

function run(over: Partial<RoughSketchRun> = {}): RoughSketchRun {
  return { ...BASE, ...over };
}

describe("Rough Sketch words and replay", () => {
  it("plans a serial replay from stroke times with a capped gap", () => {
    const strokes: SketchStroke[] = [
      { points: [[0, 0, 0], [1, 1, 500]] },
      { points: [[2, 2, 2500], [3, 3, 2600]] },
    ];
    expect(REPLAY_GAP_MS).toBe(400);
    expect(replayPlan(strokes)).toEqual([
      { delay: 0, duration: 500 },
      { delay: 900, duration: 100 },
    ]);
  });

  it("gives a one-point stroke the minimum play time", () => {
    expect(replayPlan([{ points: [[5, 5, 0]] }])).toEqual([{ delay: 0, duration: 80 }]);
  });

  it("turns points into a path, including a visible one-point stroke", () => {
    expect(strokePath([[0, 0, 0], [10, 20, 5]])).toBe("M0 0L10 20");
    expect(strokePath([[5, 5, 0]])).toBe("M5 5h0.1");
  });

  it("words the prompts, clock and remaining guesses", () => {
    expect(DRAW_PROMPT).toBe("Draw it. Sixty seconds from your first line.");
    expect(INK_OUT).toBe("That's all the ink.");
    expect(TIME_UP).toBe("Time's up. Send it when you're ready.");
    expect(TEN_SECONDS).toBe("10 seconds left.");
    expect(secondsAside(42)).toBe("42s");
    expect(guessesLeftLine(3)).toBe("3 guesses left");
    expect(guessesLeftLine(2)).toBe("2 guesses left");
    expect(guessesLeftLine(1)).toBe("1 guess left");
  });

  it("uses readable word case in sentences", () => {
    expect(sentenceWord("Samosa")).toBe("samosa");
    expect(sentenceWord("Water bottle")).toBe("water bottle");
    expect(sentenceWord("ID card")).toBe("ID card");
  });

  it("names the sent drawing", () => {
    expect(sentLine("Kavya")).toBe("Kavya sent the drawing.");
  });

  it("words waits for a drawer and a guesser truthfully", () => {
    expect(sketchWaitLine(run(), { partnerName: "Kavya", live: true, left: false })).toEqual({
      heading: "Kavya is guessing…",
      detail: "",
    });
    expect(sketchWaitLine(run({ drawer: "me" }), { partnerName: "Kavya", live: false, left: false })).toEqual({
      heading: "Sent.",
      detail: "Kavya guesses whenever they're next here.",
    });
    expect(sketchWaitLine(run({ drawer: "them", hasDrawing: false, strokes: null }), {
      partnerName: "Kavya",
      live: true,
      left: false,
    })).toEqual({ heading: "Kavya is drawing…", detail: "" });
    expect(sketchWaitLine(run({ drawer: "them", hasDrawing: false, strokes: null }), {
      partnerName: "Kavya",
      live: false,
      left: false,
    })).toEqual({ heading: "Kavya hasn't drawn yet.", detail: "You guess once they send it." });
    expect(sketchWaitLine(run(), { partnerName: "Kavya", live: false, left: true })).toEqual({
      heading: "Kavya stepped away.",
      detail: "The game is saved.",
    });
  });

  it("words guesses in the drawer's and guesser's voices", () => {
    expect(sketchGuessLine({ text: "chai", right: false }, false, 2, "Kavya")).toBe(
      "Not it. Two guesses left.",
    );
    expect(sketchGuessLine({ text: "chai", right: false }, false, 1, "Kavya")).toBe(
      "Not it. One guess left.",
    );
    expect(sketchGuessLine({ text: "Samosa", right: false }, false, 0, "Kavya")).toBe("Not it.");
    expect(sketchGuessLine({ text: "Samosa", right: true }, false, 1, "Kavya")).toBe("You got it.");
    expect(sketchGuessLine({ text: "chai", right: false }, true, 2, "Kavya")).toBe(
      "Kavya guessed chai. Not it.",
    );
    expect(sketchGuessLine({ text: "Samosa", right: true }, true, 1, "Kavya")).toBe("Kavya got it.");
  });

  it("keeps the word out of the guesser's drawing name until completion", () => {
    expect(drawingName(run(), "Kavya")).toBe("Your drawing");
    expect(drawingName(run({ drawer: "them", word: null }), "Kavya")).toBe("Kavya's drawing");
    expect(drawingName(run({ drawer: "them", word: "Samosa", status: "completed" }), "Kavya")).toBe(
      "Kavya's drawing of samosa",
    );
    expect(drawingName(run({ word: "Samosa", status: "completed" }), "Kavya")).toBe(
      "Your drawing of samosa",
    );
  });

  it("words a found or unguessed finish and omits an ended result", () => {
    expect(
      sketchFinish(
        run({ drawer: "them", status: "completed", completedAt: 2, guesses: [{ text: "Samosa", right: true }], guessed: true }),
        "Kavya",
      ),
    ).toEqual({
      heading: "You got it.",
      stubTitle: "Got it",
      stubLine: "Rough Sketch · Samosa in\u00a01\u00a0guess",
    });
    expect(
      sketchFinish(
        run({ word: "Samosa", status: "completed", completedAt: 2, guessed: true }),
        "Kavya",
      )?.heading,
    ).toBe("Kavya got it.");
    expect(
      sketchFinish(
        run({ status: "completed", completedAt: 2, guessed: false, guesses: [{ text: "chai", right: false }] }),
        "Kavya",
      ),
    ).toEqual({
      heading: "The word was samosa.",
      stubTitle: "Not this time",
      stubLine: "Rough Sketch · Samosa",
    });
    expect(sketchFinish(run({ status: "completed", ended: true, guessed: null }), "Kavya")).toBeNull();
  });

  it("words the shared moment from the server result", () => {
    expect(
      sketchMoment(
        run({ drawer: "them", status: "completed", completedAt: 2, guessed: true, guesses: [{ text: "Samosa", right: true }] }),
        "Kavya",
      ),
    ).toEqual({ title: "You guessed samosa", detail: "First guess" });
    expect(
      sketchMoment(
        run({
          status: "completed",
          completedAt: 2,
          guessed: true,
          guesses: [{ text: "Samosa", right: true }, { text: "Samosa", right: true }],
        }),
        "Kavya",
      ),
    ).toEqual({ title: "Kavya guessed samosa", detail: "In 2 guesses" });
    expect(
      sketchMoment(
        run({ status: "completed", completedAt: 2, guessed: false, guesses: [{ text: "chai", right: false }] }),
        "Kavya",
      ),
    ).toEqual({ title: "Samosa went unguessed", detail: "Three guesses, not this time" });
  });
});
