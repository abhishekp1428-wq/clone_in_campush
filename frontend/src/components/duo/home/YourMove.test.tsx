import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { YourMove as Move } from "@/lib/duo";
import { YourMove } from "./YourMove";

const move = (activity: Move["activity"], title: string): Move => ({
  kind: "resume",
  title,
  detail: "",
  room: "games",
  activity,
});

describe("Your move's lines", () => {
  it("keep their one word at its own width, so a long line at a large text size never squeezes it", () => {
    render(
      <YourMove
        moves={[move("petals", "Your turn in Petals"), move("truth_or_dare", "Truth or Dare · in progress")]}
        sent={null}
        partner={{ role: "them", name: "Kavya", photo: undefined }}
        onJoin={vi.fn()}
        onNotNow={vi.fn()}
        onOpen={vi.fn()}
        onGo={vi.fn()}
      />,
    );
    const line = screen.getByText(/Truth or Dare/).closest("li");
    expect(line).not.toBeNull();
    expect(within(line!).getByRole("button")).toHaveClass("shrink-0");
  });
});
