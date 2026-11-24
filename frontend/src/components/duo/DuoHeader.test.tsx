import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DuoHeader } from "./DuoHeader";

describe("the Duo's header", () => {
  it("grows with large text once the name shows, rather than spilling up under the clock", () => {
    render(
      <DuoHeader
        partner={{ role: "them", name: "Bob Kapoor", photo: undefined }}
        me={{ role: "me", name: "Asha Rao", photo: undefined }}
        subtitle="Your Duo"
        scrolled
        onBack={vi.fn()}
        backLabel="Back to Matches"
      />,
    );
    const row = screen.getByRole("button", { name: "Back to Matches" }).parentElement as HTMLElement;
    // At Android's 200% text the name and its line need about 70px: a fixed 48px row centred them out of it.
    expect(row.style.minHeight).toBe("48px");
    expect(row.style.height).toBe("");
  });
});
