import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MITS } from "@/test/fixtures";
import { DiscoverHeader } from "./DiscoverHeader";

vi.mock("@/state/useApp", () => ({ useSignedInUser: () => ({ college: MITS }) }));

describe("Discover's header", () => {
  it("opens Set me up from its own button, beside the swaps", () => {
    const onSetMeUp = vi.fn();
    const onLikes = vi.fn();
    render(<DiscoverHeader likesRemaining={4} onLikes={onLikes} onSetMeUp={onSetMeUp} />);
    const button = screen.getByRole("button", { name: "Set me up" });
    // A 44px target, even though the row stays compact.
    expect(button).toHaveClass("min-h-11");
    fireEvent.click(button);
    expect(onSetMeUp).toHaveBeenCalledOnce();
    expect(onLikes).not.toHaveBeenCalled();
    // It sits before the swaps button, left of it.
    const buttons = screen.getAllByRole("button");
    expect(buttons[0]).toBe(button);
  });
});
