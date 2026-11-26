import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/services/api";
import { newDuo } from "@/state/duo/model";
import type { Duo, DuoActivityRun, ProfileId } from "@/types";
import { useRun } from "./useRun";

const off = () => new ApiError({ kind: "http", status: 409, code: "after_dark_off", title: "After dark is off in this Duo." });

const run = { id: "run-1", kind: "truth_or_dare", status: "inProgress", turns: [], turn: "me", turnNumber: 1 } as unknown as DuoActivityRun;
const app = {
  startActivity: vi.fn(async () => run),
  answerActivity: vi.fn(async (): Promise<DuoActivityRun> => {
    throw off();
  }),
  endActivity: vi.fn(),
  refreshActivity: vi.fn(async () => run),
  syncDuo: vi.fn(async () => undefined),
  duos: [] as Duo[],
};
vi.mock("@/state/useApp", () => ({ useApp: () => app }));

const duo: Duo = { ...newDuo("duo-1", "p" as ProfileId, 1), runs: [run] };

beforeEach(() => {
  vi.clearAllMocks();
  app.startActivity.mockImplementation(async () => run);
});

describe("useRun when After dark has been switched off", () => {
  it("reads the Duo again when an answer is refused, so the page turns to the off state", async () => {
    const { result } = renderHook(() => useRun(duo, "truth_or_dare"));
    await waitFor(() => expect(result.current.run?.id).toBe("run-1"));
    await act(async () => {
      await result.current.answer("t1-pick", { type: "tod_pick", choice: "truth" });
    });
    expect(app.syncDuo).toHaveBeenCalledWith("duo-1");
  });

  it("reads the Duo again when the game can't even start", async () => {
    app.startActivity.mockImplementation(async () => {
      throw off();
    });
    renderHook(() => useRun(duo, "truth_or_dare"));
    await waitFor(() => expect(app.syncDuo).toHaveBeenCalledWith("duo-1"));
  });

  it("leaves every other refusal alone", async () => {
    app.answerActivity.mockImplementationOnce(async () => {
      throw new ApiError({ kind: "http", status: 409, code: "not_your_part", title: "Not yours." });
    });
    const { result } = renderHook(() => useRun(duo, "truth_or_dare"));
    await waitFor(() => expect(result.current.run?.id).toBe("run-1"));
    await act(async () => {
      await result.current.answer("t1-pick", { type: "tod_pick", choice: "truth" });
    });
    expect(app.syncDuo).not.toHaveBeenCalled();
  });
});
