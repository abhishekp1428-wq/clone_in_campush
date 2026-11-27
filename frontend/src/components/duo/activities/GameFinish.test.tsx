import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { formatShortDate } from "@/lib/date";
import type { Finish } from "@/lib/games/results";
import { GameFinish } from "./gameParts";

const finishSeen = vi.hoisted(() => vi.fn());
vi.mock("./finishSeen", () => ({ markFinishSeen: finishSeen }));

const COMPLETED_AT = Date.parse("2026-11-21T18:00:00Z");
const finish: Finish = {
  heading: "You take it.",
  stubTitle: "You won",
  stubLine: "Tic-tac-toe",
};
const actions = {
  onAgain: vi.fn(),
  onTalk: vi.fn(),
  onDone: vi.fn(),
};

describe("GameFinish", () => {
  it("shows the shared finish heading, stub, date and kept line", async () => {
    render(
      <GameFinish
        finish={finish}
        runId="run-finished"
        at={COMPLETED_AT}
        error={null}
        reduce
        {...actions}
      />,
    );
    expect(screen.getByRole("heading", { name: "You take it." })).toBeInTheDocument();
    expect(screen.getByText("You won")).toBeInTheDocument();
    const day = formatShortDate(COMPLETED_AT).replace(/ /g, "\u00a0");
    const expectedLine = `Tic-tac-toe\u00a0\u00b7 ${day}`;
    expect(
      await screen.findByText((_, element) => element?.textContent === expectedLine),
    ).toBeInTheDocument();
    expect(screen.getByText("Kept in your Duo.")).toBeInTheDocument();
  });

  it("marks only a real finish as seen", () => {
    const { rerender } = render(
      <GameFinish finish={finish} runId="run-finished" at={COMPLETED_AT} error={null} reduce {...actions} />,
    );
    expect(finishSeen).toHaveBeenCalledWith("run-finished");
    finishSeen.mockClear();
    rerender(
      <GameFinish finish={null} runId="run-ended" at={COMPLETED_AT} error={null} reduce {...actions} />,
    );
    expect(finishSeen).not.toHaveBeenCalled();
  });

  it("shows an ended run without a result stub", () => {
    render(<GameFinish finish={null} runId="run-ended" at={COMPLETED_AT} error={null} reduce {...actions} />);
    expect(screen.getByText("This game was ended. It won't count.")).toBeInTheDocument();
    expect(screen.queryByText("You won")).not.toBeInTheDocument();
    expect(screen.queryByText("Kept in your Duo.")).not.toBeInTheDocument();
  });

  it("wires Rematch, Talk about it and Back to games", () => {
    render(<GameFinish finish={null} runId="run-ended" at={COMPLETED_AT} error={null} reduce {...actions} />);
    fireEvent.click(screen.getByRole("button", { name: "Rematch" }));
    fireEvent.click(screen.getByRole("button", { name: "Talk about it" }));
    fireEvent.click(screen.getByRole("button", { name: "Back to games" }));
    expect(actions.onAgain).toHaveBeenCalledOnce();
    expect(actions.onTalk).toHaveBeenCalledOnce();
    expect(actions.onDone).toHaveBeenCalledOnce();
  });
});
