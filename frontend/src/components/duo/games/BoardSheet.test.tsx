import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Board } from "@/types";
import { BoardSheet } from "./BoardSheet";

const service = vi.hoisted(() => ({ board: vi.fn(), reportName: vi.fn() }));
vi.mock("@/services", () => ({ duoService: service }));

const BOARD: Board = {
  board: "together",
  unit: "points",
  weekStart: 0,
  weekEnd: 0,
  entries: [
    { rank: 1, duoId: "d2", name: "Chai Club", people: ["Aman", "Riya"], score: 14, you: false },
    { rank: 2, duoId: "d1", name: "Night Owls", people: null, score: 9, you: true },
  ],
  you: { rank: 2, score: 9, onBoard: true, missing: null },
  lastWeek: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  service.board.mockResolvedValue(BOARD);
  service.reportName.mockResolvedValue(undefined);
});

describe("the campus board", () => {
  it("lists couples best first, with your own place", async () => {
    render(<BoardSheet open duoId="d1" afterDark={false} onClose={vi.fn()} />);
    expect(await screen.findByText("Chai Club")).toBeInTheDocument();
    expect(screen.getByText("Aman & Riya")).toBeInTheDocument();
    expect(screen.getByText("You're #2 with 9.")).toBeInTheDocument();
    expect(service.board).toHaveBeenCalledWith("d1", "together", expect.any(AbortSignal));
  });

  it("shows the After dark games' boards only while it's on for both", async () => {
    const { rerender } = render(<BoardSheet open duoId="d1" afterDark={false} onClose={vi.fn()} />);
    await screen.findByText("Chai Club");
    expect(screen.queryByRole("tab", { name: "Swim" })).not.toBeInTheDocument();
    rerender(<BoardSheet open duoId="d1" afterDark onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("tab", { name: "Swim" }));
    expect(service.board).toHaveBeenLastCalledWith("d1", "swim_team", expect.any(AbortSignal));
  });

  it("lets you report another couple's name, but not your own", async () => {
    render(<BoardSheet open duoId="d1" afterDark={false} onClose={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Report the name Chai Club" }));
    expect(service.reportName).toHaveBeenCalledWith("d2");
    expect(screen.queryByRole("button", { name: "Report the name Night Owls" })).not.toBeInTheDocument();
  });

  it("says why your Duo isn't on the board", async () => {
    service.board.mockResolvedValue({ ...BOARD, entries: [], you: { rank: null, score: 0, onBoard: false, missing: "name" } });
    render(<BoardSheet open duoId="d1" afterDark={false} onClose={vi.fn()} />);
    expect(await screen.findByText(/Name your Duo in its settings/)).toBeInTheDocument();
  });
});
