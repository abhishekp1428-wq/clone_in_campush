import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { newDuo } from "@/state/duo/model";
import type { Duo, NeverHaveIEverRun, ProfileId } from "@/types";
import { useRun } from "./useRun";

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
  startActivity: vi.fn(async () => run),
  answerActivity: vi.fn(),
  endActivity: vi.fn(async () => ended),
};
vi.mock("@/state/useApp", () => ({ useApp: () => app }));

const duo: Duo = { ...newDuo("duo-1", "p" as ProfileId, 1), runs: [run] };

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
