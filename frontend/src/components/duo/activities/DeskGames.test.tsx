import { act, fireEvent, render, screen } from "@testing-library/react";
import type * as FramerMotion from "framer-motion";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UNKNOWN_PRESENCE } from "@/lib/duo";
import { newDuo } from "@/state/duo/model";
import type { ChessRun, DuoActivityRun, LudoRun, ProfileId, QuizBattleRun, WordBattleRun } from "@/types";
import { Chess } from "./Chess";
import { Ludo } from "./Ludo";
import { QuizBattle } from "./QuizBattle";
import type { ActivityScreenProps } from "./types";
import { WordBattle } from "./WordBattle";

vi.mock("framer-motion", async (importOriginal) => ({
  ...(await importOriginal<typeof FramerMotion>()),
  useReducedMotion: () => true,
}));

const answer = vi.fn(async () => null);
const handle: { run: DuoActivityRun | undefined; busy: boolean } = { run: undefined, busy: false };
vi.mock("./useRun", () => ({
  useRun: () => ({ ...handle, error: null, limit: null, answer, end: vi.fn(), restart: vi.fn() }),
}));
const NOW = Date.parse("2026-12-07T18:00:00Z");
vi.mock("@/state/useApp", () => ({ useApp: () => ({ setStarter: vi.fn(), clock: NOW }) }));

const base = {
  id: "run-1",
  status: "inProgress" as const,
  startedBy: "me" as const,
  startedAt: NOW,
  updatedAt: NOW,
  completedAt: null,
  ended: false,
  version: 1,
  moment: null,
};

function props(): ActivityScreenProps {
  return {
    duo: newDuo("duo-1", "p" as ProfileId, 1),
    profile: {} as ActivityScreenProps["profile"],
    viewer: null,
    partner: { role: "them", name: "Kavya", photo: undefined },
    me: { role: "me", name: "Shashank", photo: undefined },
    presence: UNKNOWN_PRESENCE,
    live: false,
    onClose: vi.fn(),
    onTalk: vi.fn(),
  };
}

const OPENING = [
  "bR", "bN", "bB", "bQ", "bK", "bB", "bN", "bR",
  ...Array<string>(8).fill("bP"),
  ...Array<null>(32).fill(null),
  ...Array<string>(8).fill("wP"),
  "wR", "wN", "wB", "wQ", "wK", "wB", "wN", "wR",
];

function chess(over: Partial<ChessRun> = {}): ChessRun {
  return {
    ...base,
    kind: "chess",
    color: "white",
    board: OPENING,
    moves: [],
    turn: "me",
    legal: [{ from: 52, to: 36, promotes: false }],
    inCheck: false,
    result: null,
    winner: null,
    ...over,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  handle.run = undefined;
  handle.busy = false;
});

describe("Chess", () => {
  it("plays a piece to a square the server allows, after you confirm it", () => {
    handle.run = chess();
    render(<Chess {...props()} />);
    fireEvent.click(screen.getByRole("gridcell", { name: "e2, white pawn" }));
    fireEvent.click(screen.getByRole("gridcell", { name: "e4, can move here" }));
    fireEvent.click(screen.getByRole("button", { name: "Play e2 to e4" }));
    expect(answer).toHaveBeenCalledWith("m1", { type: "chess_move", fromSquare: 52, toSquare: 36 });
  });

  it("asks which piece a pawn becomes on the last rank", () => {
    const board = Array<string | null>(64).fill(null);
    board[8] = "wP";
    board[60] = "wK";
    board[4] = "bK";
    handle.run = chess({ board, legal: [{ from: 8, to: 0, promotes: true }] });
    render(<Chess {...props()} />);
    fireEvent.click(screen.getByRole("gridcell", { name: "a7, white pawn" }));
    fireEvent.click(screen.getByRole("gridcell", { name: "a8, can move here" }));
    fireEvent.click(screen.getByRole("radio", { name: "knight" }));
    fireEvent.click(screen.getByRole("button", { name: "Play a7 to a8" }));
    expect(answer).toHaveBeenCalledWith("m1", { type: "chess_move", fromSquare: 8, toSquare: 0, promotion: "n" });
  });

  it("asks twice before resigning", () => {
    handle.run = chess();
    render(<Chess {...props()} />);
    fireEvent.click(screen.getByRole("button", { name: "Resign" }));
    expect(answer).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Tap again to resign" }));
    expect(answer).toHaveBeenCalledWith("resign", { type: "resign" });
  });

  it("can't move on the other person's turn", () => {
    handle.run = chess({ turn: "them", legal: [] });
    render(<Chess {...props()} />);
    fireEvent.click(screen.getByRole("gridcell", { name: "e2, white pawn" }));
    expect(screen.getByRole("button", { name: "Play here" })).toBeDisabled();
  });
});

function ludo(over: Partial<LudoRun> = {}): LudoRun {
  return {
    ...base,
    kind: "ludo",
    color: "red",
    mine: [-1, 5, 12, -1],
    theirs: [-1, -1, -1, -1],
    turn: "me",
    dice: 6,
    choices: [0, 1, 2],
    key: "m3",
    steps: [{ by: "them", dice: 3, token: null, from: null, to: null, captured: 0, auto: false, passed: "no_move" }],
    winner: null,
    ...over,
  };
}

describe("Ludo", () => {
  it("moves the token you choose with the roll", () => {
    handle.run = ludo();
    render(<Ludo {...props()} />);
    expect(screen.getByLabelText("Rolled 6")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Token 3" }));
    expect(answer).toHaveBeenCalledWith("m3", { type: "token", token: 2 });
    expect(screen.getByText("Kavya rolled 3: no move.", { selector: "li" })).toBeInTheDocument();
  });

  it("offers nothing to move on the other person's turn", () => {
    handle.run = ludo({ turn: "them", choices: [], key: null });
    render(<Ludo {...props()} />);
    expect(screen.queryByRole("button", { name: /^Token/ })).not.toBeInTheDocument();
    expect(screen.getByText("Kavya's turn.")).toBeInTheDocument();
  });
});

function quiz(over: Partial<QuizBattleRun> = {}): QuizBattleRun {
  return {
    ...base,
    kind: "quiz_battle",
    roundsTotal: 7,
    seconds: 15,
    openRound: null,
    openQuestion: null,
    openedAt: null,
    rounds: [],
    sealed: [],
    partnerAnswered: [],
    totals: { mine: 0, theirs: 0 },
    winner: null,
    ...over,
  };
}

const QUESTION = { category: "Word & Logic", prompt: "What is 15% of 200?", options: ["20", "25", "30", "35"] };

describe("Quiz Battle", () => {
  it("opens a question only when you ask, then sends the option you pick", async () => {
    handle.run = quiz();
    const { rerender } = render(<QuizBattle {...props()} />);
    fireEvent.click(screen.getByRole("button", { name: "Show the question" }));
    expect(answer).toHaveBeenCalledWith("r1-open", { type: "open" });
    await act(async () => {});

    handle.run = quiz({ openRound: 1, openQuestion: QUESTION, openedAt: Date.now() });
    rerender(<QuizBattle {...props()} />);
    fireEvent.click(screen.getByRole("button", { name: /30/ }));
    expect(answer).toHaveBeenLastCalledWith("r1", { type: "quiz", choice: 2 });
  });

  it("shows the right answer and both picks once both have answered", () => {
    handle.run = quiz({
      rounds: [{ question: QUESTION, correct: 2, mine: 2, theirs: 1, minePoints: 15, theirsPoints: 0 }],
      totals: { mine: 15, theirs: 0 },
    });
    render(<QuizBattle {...props()} />);
    expect(screen.getByLabelText("Right answer")).toBeInTheDocument();
    expect(screen.getByText("You +15 · Kavya +0")).toBeInTheDocument();
  });
});

function words(over: Partial<WordBattleRun> = {}): WordBattleRun {
  return {
    ...base,
    kind: "word_battle",
    roundsTotal: 3,
    seconds: 45,
    openRound: 1,
    openRack: ["S", "T", "A", "R", "I", "N", "G"],
    openedAt: Date.now(),
    rounds: [],
    sealed: [],
    sealedPlays: [],
    partnerAnswered: [],
    totals: { mine: 0, theirs: 0 },
    winner: null,
    ...over,
  };
}

describe("Word Battle", () => {
  it("builds words from the rack's tiles and hands them in", () => {
    handle.run = words();
    render(<WordBattle {...props()} />);
    for (const letter of ["R", "A", "I", "N"]) fireEvent.click(screen.getByRole("button", { name: letter }));
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(screen.getByRole("list", { name: "Your words" })).toHaveTextContent("rain");
    fireEvent.click(screen.getByRole("button", { name: "Hand in 1 word" }));
    expect(answer).toHaveBeenCalledWith("r1", { type: "words", words: ["rain"] });
  });

  it("won't add a word the rack can't make", () => {
    handle.run = words();
    render(<WordBattle {...props()} />);
    fireEvent.change(screen.getByLabelText("Your word"), { target: { value: "ZEBRA" } });
    expect(screen.getByRole("button", { name: "Add" })).toBeDisabled();
  });
});
