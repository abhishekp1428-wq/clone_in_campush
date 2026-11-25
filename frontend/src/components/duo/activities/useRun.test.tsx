import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import type * as FramerMotion from "framer-motion";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UNKNOWN_PRESENCE } from "@/lib/duo";
import { ApiError, describeError } from "@/services/api";
import { newDuo } from "@/state/duo/model";
import type {
  DotsAndBoxesRun,
  Duo,
  DuoActivityRun,
  DropFourRun,
  NameGameRun,
  NeverHaveIEverRun,
  PetalsRun,
  ProfileId,
  RoughSketchRun,
  StonePaperScissorsRun,
  TicTacToeRun,
  TurnMove,
} from "@/types";
import { answered } from "./answered";
import { NameGame } from "./NameGame";
import { StonePaperScissors } from "./StonePaperScissors";
import type { ActivityScreenProps } from "./types";
import { useRun } from "./useRun";

vi.mock("framer-motion", async (importOriginal) => ({
  ...(await importOriginal<typeof FramerMotion>()),
  useReducedMotion: () => true,
}));

const run: NeverHaveIEverRun = {
  id: "run-1",
  kind: "never_have_i_ever",
  status: "inProgress",
  startedBy: "me",
  startedAt: 1,
  updatedAt: 1,
  completedAt: null,
  ended: false,
  version: 1,
  moment: null,
  questionIds: ["a"],
  rounds: [],
  sealed: [],
  partnerAnswered: [],
};
const ended: NeverHaveIEverRun = { ...run, status: "completed", version: 2 };

const app = {
  startActivity: vi.fn(async (): Promise<DuoActivityRun> => run),
  answerActivity: vi.fn(),
  endActivity: vi.fn(async () => ended),
  refreshActivity: vi.fn(async (): Promise<DuoActivityRun> => run),
  setStarter: vi.fn(),
};
vi.mock("@/state/useApp", () => ({ useApp: () => app }));

const duo: Duo = { ...newDuo("duo-1", "p" as ProfileId, 1), runs: [run] };

beforeEach(() => {
  vi.clearAllMocks();
  app.startActivity.mockResolvedValue(run);
  app.refreshActivity.mockResolvedValue(run);
});

describe("useRun end", () => {
  it("ends the run through the app and gives back the ended run", async () => {
    const { result } = renderHook(() => useRun(duo, "never_have_i_ever"));
    await waitFor(() => expect(result.current.run?.id).toBe("run-1"));
    let got: unknown = null;
    await act(async () => {
      got = await result.current.end();
    });
    expect(app.endActivity).toHaveBeenCalledWith("duo-1", "run-1");
    expect(got).toEqual(ended);
  });

  it("gives back null and says why when ending fails", async () => {
    app.endActivity.mockRejectedValueOnce(new Error("Nope"));
    const { result } = renderHook(() => useRun(duo, "never_have_i_ever"));
    await waitFor(() => expect(result.current.run?.id).toBe("run-1"));
    let got: unknown = "x";
    await act(async () => {
      got = await result.current.end();
    });
    expect(got).toBeNull();
    expect(result.current.error).not.toBeNull();
  });
});

describe("useRun on a finish you didn't see", () => {
  const finished: NeverHaveIEverRun = { ...run, id: "run-done", status: "completed", version: 5 };
  const withFinished: Duo = { ...duo, runs: [finished] };

  it("shows that finished run, and starts nothing", () => {
    const onAgain = vi.fn();
    const { result } = renderHook(() =>
      useRun(withFinished, "never_have_i_ever", { unseen: { runId: "run-done", onAgain } }),
    );
    expect(result.current.run).toBe(finished);
    expect(app.startActivity).not.toHaveBeenCalled();
  });

  it("hands Rematch to the page, which goes on to the cover", () => {
    const onAgain = vi.fn();
    const { result } = renderHook(() =>
      useRun(withFinished, "never_have_i_ever", { unseen: { runId: "run-done", onAgain } }),
    );
    act(() => result.current.restart());
    expect(onAgain).toHaveBeenCalledOnce();
    expect(app.startActivity).not.toHaveBeenCalled();
  });
});

/** A call whose answer reached the server, but whose response never came back. */
const lostCall = (title: string) => new ApiError({ kind: "http", status: 409, code: "answer_not_sent", title });

function screenProps(on: Duo): ActivityScreenProps {
  return {
    duo: on,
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

const sps = (over: Partial<StonePaperScissorsRun> = {}): StonePaperScissorsRun => ({
  id: "sps-1",
  kind: "stone_paper_scissors",
  status: "inProgress",
  startedBy: "me",
  startedAt: 1,
  updatedAt: 1,
  completedAt: null,
  version: 1,
  moment: null,
  ended: false,
  rounds: [],
  score: { mine: 0, theirs: 0 },
  sealed: null,
  partnerThrew: false,
  winner: null,
  ...over,
});

const npat = (over: Partial<NameGameRun> = {}): NameGameRun => ({
  id: "npat-1",
  kind: "name_place_animal_thing",
  status: "inProgress",
  startedBy: "me",
  startedAt: 1,
  updatedAt: 1,
  completedAt: null,
  version: 1,
  moment: null,
  ended: false,
  rounds: [],
  sealed: [],
  partnerAnswered: [],
  openRound: null,
  openLetter: null,
  openedAt: null,
  totals: { mine: 0, theirs: 0 },
  winner: null,
  ...over,
});

const withRun = (one: DuoActivityRun): Duo => ({ ...newDuo("duo-1", "p" as ProfileId, 1), runs: [one] });

const THROW_LOST = "Couldn't send your throw.";

describe("useRun after a lost answer", () => {
  it("Stone Paper Scissors: a lost throw, then its reveal, clears the error", async () => {
    const before = sps({ partnerThrew: true });
    app.startActivity.mockResolvedValue(before);
    app.answerActivity.mockRejectedValueOnce(lostCall(THROW_LOST));
    const view = render(<StonePaperScissors {...screenProps(withRun(before))} />);
    fireEvent.click(await screen.findByRole("radio", { name: "Paper" }));
    fireEvent.click(screen.getByRole("button", { name: "Lock in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(THROW_LOST);

    // The server took it after all: the next copy of the run has the round revealed.
    const after = sps({
      version: 2,
      rounds: [{ mine: "paper", theirs: "stone", winner: "me" }],
      score: { mine: 1, theirs: 0 },
    });
    view.rerender(<StonePaperScissors {...screenProps(withRun(after))} />);
    expect(screen.getByRole("heading", { name: "Yours." })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });

  it("Name Place Animal Thing: a lost open, then the run showing it open, clears the error", async () => {
    const before = npat();
    app.startActivity.mockResolvedValue(before);
    app.answerActivity.mockRejectedValueOnce(lostCall("Couldn't open the next round."));
    const view = render(<NameGame {...screenProps(withRun(before))} />);
    fireEvent.click(await screen.findByRole("button", { name: "Show the letter" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't open the next round.");

    const after = npat({ version: 2, openRound: 1, openLetter: "K", openedAt: Date.now() });
    view.rerender(<NameGame {...screenProps(withRun(after))} />);
    expect(screen.getByRole("button", { name: "Hand it in" })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });

  it("keeps the error while newer copies of the run don't show the answer", async () => {
    const before = sps();
    app.startActivity.mockResolvedValue(before);
    app.answerActivity.mockRejectedValueOnce(lostCall(THROW_LOST));
    const view = render(<StonePaperScissors {...screenProps(withRun(before))} />);
    fireEvent.click(await screen.findByRole("radio", { name: "Paper" }));
    fireEvent.click(screen.getByRole("button", { name: "Lock in" }));
    await screen.findByRole("alert");
    // Only their throw arrived; yours isn't in.
    view.rerender(<StonePaperScissors {...screenProps(withRun(sps({ version: 2, partnerThrew: true })))} />);
    expect(screen.getByRole("alert")).toHaveTextContent(THROW_LOST);
  });

  it("clears it at once when the answer showed up before the call failed", async () => {
    const before = sps();
    app.startActivity.mockResolvedValue(before);
    let fail: (failure: unknown) => void = () => undefined;
    app.answerActivity.mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          fail = reject;
        }),
    );
    const { result, rerender } = renderHook(({ on }) => useRun(on, "stone_paper_scissors"), {
      initialProps: { on: withRun(before) },
    });
    await waitFor(() => expect(result.current.run?.id).toBe("sps-1"));
    let sent: Promise<unknown> = Promise.resolve();
    act(() => {
      sent = result.current.answer("r1", { type: "throw", throw: "paper" });
    });
    // The live event lands first; then the response is lost.
    rerender({ on: withRun(sps({ version: 2, sealed: "paper" })) });
    await act(async () => {
      fail(lostCall(THROW_LOST));
      await sent;
    });
    await waitFor(() => expect(result.current.error).toBeNull());
  });

  it("leaves no error beside an answer the run already showed in when it was sent", async () => {
    // A retry of a throw that had landed: the copy it went out against already has it sealed.
    const landed = sps({ version: 2, sealed: "paper" });
    app.startActivity.mockResolvedValue(landed);
    app.answerActivity.mockRejectedValueOnce(lostCall(THROW_LOST));
    const { result } = renderHook(() => useRun(withRun(landed), "stone_paper_scissors"));
    await waitFor(() => expect(result.current.run?.id).toBe("sps-1"));
    await act(async () => {
      await result.current.answer("r1", { type: "throw", throw: "paper" });
    });
    await waitFor(() => expect(result.current.error).toBeNull());
  });

  it("sends a fresh command once the lost answer is shown in", async () => {
    const before = sps();
    app.startActivity.mockResolvedValue(before);
    app.answerActivity.mockRejectedValueOnce(lostCall(THROW_LOST));
    const { result, rerender } = renderHook(({ on }) => useRun(on, "stone_paper_scissors"), {
      initialProps: { on: withRun(before) },
    });
    await waitFor(() => expect(result.current.run?.id).toBe("sps-1"));
    await act(async () => {
      await result.current.answer("r1", { type: "throw", throw: "paper" });
    });
    expect(result.current.error).toBe(THROW_LOST);
    const firstCommand: unknown = app.answerActivity.mock.calls[0]?.[4];
    rerender({ on: withRun(sps({ version: 2, sealed: "paper" })) });
    await waitFor(() => expect(result.current.error).toBeNull());
    app.answerActivity.mockResolvedValueOnce(sps({ version: 3, sealed: "paper" }));
    await act(async () => {
      await result.current.answer("r1", { type: "throw", throw: "paper" });
    });
    expect(app.answerActivity.mock.calls[1]?.[4]).not.toBe(firstCommand);
  });

  it("Stone Paper Scissors: a lost last throw, then 'already answered' on the retry, shows that game's finish and starts no new one", async () => {
    const mine = { mine: "paper", theirs: "stone", winner: "me" } as const;
    const before = sps({ version: 4, rounds: [mine, mine], score: { mine: 2, theirs: 0 }, partnerThrew: true });
    const finished = sps({
      version: 5,
      status: "completed",
      updatedAt: 5,
      completedAt: 5,
      rounds: [mine, mine, mine],
      score: { mine: 3, theirs: 0 },
      winner: "me",
    });
    // The app's copy of the Duo: every run the server handed back, the latest copy of each.
    const held = new Map<string, DuoActivityRun>();
    const hold = (one: DuoActivityRun) => {
      held.set(one.id, one);
      return one;
    };
    // Opening resumes the game; a start once its last throw is in would open a new one.
    app.startActivity
      .mockImplementationOnce(async () => hold(before))
      .mockImplementation(async () => hold(sps({ id: "sps-2" })));
    app.answerActivity
      .mockRejectedValueOnce(new ApiError({ kind: "network", status: 0, code: "network_error", title: "Offline" }))
      .mockRejectedValueOnce(
        new ApiError({ kind: "http", status: 409, code: "already_answered", title: "Already answered" }),
      );
    app.refreshActivity.mockImplementation(async () => hold(finished));

    const view = render(<StonePaperScissors {...screenProps(withRun(before))} />);
    fireEvent.click(await screen.findByRole("button", { name: "Next round" }));
    fireEvent.click(screen.getByRole("radio", { name: "Paper" }));
    fireEvent.click(screen.getByRole("button", { name: "Lock in" }));
    // The throw reached the server; its response never came back.
    expect(await screen.findByRole("alert")).toBeInTheDocument();

    // Sent again: the server had it already, and it was the game's last throw.
    fireEvent.click(screen.getByRole("button", { name: "Lock in" }));
    await act(async () => {
      await new Promise((settle) => setTimeout(settle, 0));
    });
    view.rerender(<StonePaperScissors {...screenProps({ ...withRun(before), runs: [...held.values()] })} />);

    expect(await screen.findByRole("heading", { name: "You take it." })).toBeInTheDocument();
    expect(app.refreshActivity).toHaveBeenCalledExactlyOnceWith("duo-1", "sps-1");
    expect(app.startActivity).toHaveBeenCalledOnce();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("useRun refresh", () => {
  it("fetches the run on screen again, through the app", async () => {
    const newer: NeverHaveIEverRun = { ...run, version: 2, partnerAnswered: ["a"] };
    app.refreshActivity.mockResolvedValueOnce(newer);
    const { result } = renderHook(() => useRun(duo, "never_have_i_ever"));
    await waitFor(() => expect(result.current.run?.id).toBe("run-1"));
    let got: unknown = null;
    await act(async () => {
      got = await result.current.refresh();
    });
    expect(app.refreshActivity).toHaveBeenCalledExactlyOnceWith("duo-1", "run-1");
    expect(got).toBe(newer);
    expect(result.current.error).toBeNull();
  });

  it("says why when the fetch fails, and gives back null", async () => {
    const offline = new ApiError({ kind: "network", status: 0, code: "network_error", title: "Offline" });
    app.refreshActivity.mockRejectedValueOnce(offline);
    const { result } = renderHook(() => useRun(duo, "never_have_i_ever"));
    await waitFor(() => expect(result.current.run?.id).toBe("run-1"));
    let got: unknown = "x";
    await act(async () => {
      got = await result.current.refresh();
    });
    expect(got).toBeNull();
    expect(result.current.error).toBe(describeError(offline));
    expect(result.current.busy).toBe(false);
    expect(result.current.run?.id).toBe("run-1");
  });

  it("clears its own refresh failure when the next refresh succeeds", async () => {
    const offline = new ApiError({ kind: "network", status: 0, code: "network_error", title: "Offline" });
    app.refreshActivity.mockRejectedValueOnce(offline).mockResolvedValueOnce(run);
    const { result } = renderHook(() => useRun(duo, "never_have_i_ever"));
    await waitFor(() => expect(result.current.run?.id).toBe("run-1"));
    await act(async () => {
      await result.current.refresh();
    });
    expect(result.current.error).toBe(describeError(offline));
    await act(async () => {
      await result.current.refresh();
    });
    expect(result.current.error).toBeNull();
  });

  it("never clears a failed answer's error: that answer still hasn't gone in", async () => {
    const offline = new ApiError({ kind: "network", status: 0, code: "network_error", title: "Offline" });
    app.answerActivity.mockRejectedValueOnce(offline);
    const { result } = renderHook(() => useRun(duo, "never_have_i_ever"));
    await waitFor(() => expect(result.current.run?.id).toBe("run-1"));
    await act(async () => {
      await result.current.answer("a", { type: "have", have: true });
    });
    expect(result.current.error).toBe(describeError(offline));
    // A quiet read of the run (a drawing's strokes, say) that doesn't show the answer in.
    await act(async () => {
      await result.current.refresh();
    });
    expect(app.refreshActivity).toHaveBeenCalledOnce();
    expect(result.current.error).toBe(describeError(offline));
  });

  it("keeps a failed answer's error even when the refresh fails too", async () => {
    const offline = new ApiError({ kind: "network", status: 0, code: "network_error", title: "Offline" });
    app.answerActivity.mockRejectedValueOnce(offline);
    app.refreshActivity.mockRejectedValueOnce(new ApiError({ kind: "http", status: 500, code: "internal", title: "Oops" }));
    const { result } = renderHook(() => useRun(duo, "never_have_i_ever"));
    await waitFor(() => expect(result.current.run?.id).toBe("run-1"));
    await act(async () => {
      await result.current.answer("a", { type: "have", have: true });
    });
    await act(async () => {
      await result.current.refresh();
    });
    expect(result.current.error).toBe(describeError(offline));
  });
});

describe("useRun sending an answer again", () => {
  const offline = () => new ApiError({ kind: "network", status: 0, code: "network_error", title: "Offline" });
  const commandOf = (call: number): unknown => app.answerActivity.mock.calls[call]?.[4];

  async function hook(on: Duo = withRun(sps())) {
    app.startActivity.mockResolvedValue(on.runs[0] as DuoActivityRun);
    const view = renderHook(({ duo: current }) => useRun(current, "stone_paper_scissors"), {
      initialProps: { duo: on },
    });
    await waitFor(() => expect(view.result.current.run?.id).toBe("sps-1"));
    return view;
  }

  it("retries a failed answer under the same command id, so the server never counts it twice", async () => {
    const { result } = await hook();
    app.answerActivity.mockRejectedValueOnce(offline());
    app.answerActivity.mockResolvedValueOnce(sps({ version: 2, sealed: "paper" }));
    await act(async () => {
      await result.current.answer("r1", { type: "throw", throw: "paper" });
    });
    expect(result.current.error).not.toBeNull();
    let got: unknown = null;
    await act(async () => {
      got = await result.current.answer("r1", { type: "throw", throw: "paper" });
    });
    expect(app.answerActivity).toHaveBeenCalledTimes(2);
    expect(commandOf(1)).toBe(commandOf(0));
    expect(got).toMatchObject({ version: 2, sealed: "paper" });
    expect(result.current.error).toBeNull();
  });

  it("sends a changed answer under a new command id", async () => {
    const { result } = await hook();
    app.answerActivity.mockRejectedValueOnce(offline());
    app.answerActivity.mockResolvedValueOnce(sps({ version: 2, sealed: "stone" }));
    await act(async () => {
      await result.current.answer("r1", { type: "throw", throw: "paper" });
    });
    await act(async () => {
      await result.current.answer("r1", { type: "throw", throw: "stone" });
    });
    expect(commandOf(1)).not.toBe(commandOf(0));
  });

  it("uses a new command id for the next answer once one went through", async () => {
    const { result } = await hook();
    app.answerActivity.mockResolvedValueOnce(sps({ version: 2, sealed: "paper" }));
    app.answerActivity.mockResolvedValueOnce(sps({ version: 3, sealed: "paper" }));
    await act(async () => {
      await result.current.answer("r1", { type: "throw", throw: "paper" });
    });
    await act(async () => {
      await result.current.answer("r1", { type: "throw", throw: "paper" });
    });
    expect(commandOf(1)).not.toBe(commandOf(0));
  });

  it("fetches that run when the server says it was sealed already (a retry whose first try got through)", async () => {
    const { result } = await hook();
    const sealed = sps({ version: 2, sealed: "paper" });
    app.answerActivity.mockRejectedValueOnce(
      new ApiError({ kind: "http", status: 409, code: "already_answered", title: "Already answered" }),
    );
    app.refreshActivity.mockResolvedValueOnce(sealed);
    let got: unknown = null;
    await act(async () => {
      got = await result.current.answer("r1", { type: "throw", throw: "paper" });
    });
    expect(app.refreshActivity).toHaveBeenCalledExactlyOnceWith("duo-1", "sps-1");
    // Only the opening started anything.
    expect(app.startActivity).toHaveBeenCalledOnce();
    expect(got).toBe(sealed);
    expect(result.current.error).toBeNull();
  });

  it("says why when another refusal comes back, and gives back null", async () => {
    const { result } = await hook();
    app.answerActivity.mockRejectedValueOnce(
      new ApiError({ kind: "http", status: 409, code: "run_closed", title: "This game is over." }),
    );
    let got: unknown = "x";
    await act(async () => {
      got = await result.current.answer("r1", { type: "throw", throw: "paper" });
    });
    expect(got).toBeNull();
    expect(result.current.error).toBe("This game is over.");
    expect(app.startActivity).toHaveBeenCalledOnce();
  });
});

describe("useRun starting", () => {
  it("starts the next run on restart after a finish", async () => {
    const finished = sps({ status: "completed", version: 9, winner: "me", score: { mine: 3, theirs: 0 } });
    const next = sps({ id: "sps-2" });
    app.startActivity.mockResolvedValueOnce(finished).mockResolvedValueOnce(next);
    const { result, rerender } = renderHook(({ duo: current }) => useRun(current, "stone_paper_scissors"), {
      initialProps: { duo: { ...withRun(finished), runs: [finished, next] } },
    });
    await waitFor(() => expect(result.current.run?.id).toBe("sps-1"));
    act(() => result.current.restart());
    expect(result.current.run).toBeUndefined();
    rerender({ duo: { ...withRun(finished), runs: [finished, next] } });
    await waitFor(() => expect(result.current.run?.id).toBe("sps-2"));
    expect(app.startActivity).toHaveBeenCalledTimes(2);
  });

  it("retries a start that failed, and clears its error", async () => {
    app.startActivity.mockRejectedValueOnce(new ApiError({ kind: "network", status: 0, code: "network_error", title: "Offline" }));
    const { result } = renderHook(() => useRun(duo, "never_have_i_ever"));
    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(result.current.limit).toBeNull();
    act(() => result.current.restart());
    await waitFor(() => expect(result.current.run?.id).toBe("run-1"));
    expect(result.current.error).toBeNull();
  });

  it("gives the plan's limit in the server's words, not an error to retry", async () => {
    app.startActivity.mockRejectedValueOnce(
      new ApiError({
        kind: "http",
        status: 402,
        code: "feature_limit_reached",
        title: "That's this week's games.",
        detail: "Crush+ plays as many as you like.",
      }),
    );
    const { result } = renderHook(() => useRun(duo, "never_have_i_ever"));
    await waitFor(() => expect(result.current.limit).not.toBeNull());
    expect(result.current.limit).toEqual({
      title: "That's this week's games.",
      detail: "Crush+ plays as many as you like.",
    });
    expect(result.current.run).toBeUndefined();
  });
});

describe("answered", () => {
  const revealed = { mine: "paper", theirs: "stone", winner: "me" } as const;

  it("has a throw in once it's sealed or revealed, and every round once the run is done", () => {
    expect(answered(sps(), "r1")).toBe(false);
    expect(answered(sps({ sealed: "stone" }), "r1")).toBe(true);
    expect(answered(sps({ rounds: [revealed] }), "r1")).toBe(true);
    expect(answered(sps({ rounds: [revealed] }), "r2")).toBe(false);
    expect(answered(sps({ status: "completed" }), "r4")).toBe(true);
  });

  it("has a letter open while it's being written, and a sheet once handed in", () => {
    expect(answered(npat(), "r1-open")).toBe(false);
    expect(answered(npat({ openRound: 1 }), "r1-open")).toBe(true);
    expect(answered(npat({ openRound: 1 }), "r1")).toBe(false);
    expect(answered(npat({ sealed: [1] }), "r1")).toBe(true);
    expect(answered(npat({ sealed: [1] }), "r1-open")).toBe(true);
    expect(answered(npat({ sealed: [1] }), "r2-open")).toBe(false);
  });

  it("has a sealed game's answer by its question", () => {
    expect(answered({ ...run, sealed: [{ questionId: "a", mine: true }] }, "a")).toBe(true);
    expect(answered(run, "a")).toBe(false);
  });

  it("recognizes each turn game's move key only after its move is in", () => {
    const move: TurnMove = { by: "me", at: 4, madeAt: 1 };
    const common = {
      id: "run-turn",
      status: "inProgress" as const,
      startedBy: "me" as const,
      startedAt: 1,
      updatedAt: 1,
      completedAt: null,
      ended: false,
      version: 1,
      moment: null,
      turn: "them" as const,
      winner: null,
    };
    const ttt: TicTacToeRun = {
      ...common,
      kind: "tic_tac_toe",
      mark: "x",
      board: Array.from({ length: 9 }, (_, i) => (i === 4 ? "me" : null)),
      moves: [move],
      line: null,
    };
    const dots: DotsAndBoxesRun = {
      ...common,
      kind: "dots_and_boxes",
      lines: Array.from({ length: 40 }, (_, i) => (i === 4 ? "me" : null)),
      boxes: Array.from({ length: 16 }, () => null),
      moves: [{ ...move, closed: [] }],
      score: { mine: 0, theirs: 0 },
    };
    const drop: DropFourRun = {
      ...common,
      kind: "drop_four",
      columns: Array.from({ length: 7 }, (_, i) => (i === 4 ? ["me"] : [])),
      moves: [move],
      line: null,
    };
    for (const run of [ttt, dots, drop]) {
      expect(answered(run, "m1")).toBe(true);
      expect(answered(run, "m2")).toBe(false);
      expect(answered(run, "word")).toBe(false);
    }
    expect(answered({ ...ttt, moves: [] }, "m1")).toBe(false);
  });

  it("recognizes Petals and Rough Sketch keys without inventing an answer", () => {
    const common = {
      id: "run-word",
      status: "inProgress" as const,
      startedBy: "me" as const,
      startedAt: 1,
      updatedAt: 1,
      completedAt: null,
      ended: false,
      version: 1,
      moment: null,
      turn: "them" as const,
      winner: null,
    };
    const petals: PetalsRun = {
      ...common,
      kind: "petals",
      setter: "me",
      offers: null,
      word: null,
      hint: null,
      pattern: null,
      guesses: [],
      wrong: 0,
    };
    expect(answered(petals, "word")).toBe(false);
    expect(answered({ ...petals, word: "proxy", pattern: ["P", null] }, "word")).toBe(true);
    expect(answered({ ...petals, pattern: ["P", null] }, "g1")).toBe(false);
    expect(answered({ ...petals, guesses: [{ letter: "P", hit: true }] }, "g1")).toBe(true);

    const sketch: RoughSketchRun = {
      ...common,
      kind: "rough_sketch",
      drawer: "me",
      word: "proxy",
      hasDrawing: false,
      strokes: null,
      guesses: [],
      guessed: null,
    };
    expect(answered(sketch, "sketch")).toBe(false);
    expect(answered({ ...sketch, hasDrawing: true }, "sketch")).toBe(true);
    expect(answered({ ...sketch, guesses: [{ text: "proxy", right: true }] }, "g1")).toBe(true);
    expect(answered(sketch, "g1")).toBe(false);
    expect(answered({ ...sketch, status: "completed" }, "unknown")).toBe(true);
  });
});
