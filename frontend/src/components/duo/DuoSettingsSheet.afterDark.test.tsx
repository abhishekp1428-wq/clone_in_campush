import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { NO_NAMING } from "@/state/duo/model";
import type { AfterDark } from "@/types";
import { DuoSettingsSheet } from "./DuoSettingsSheet";

function open(afterDark: AfterDark, onToggleAfterDark = vi.fn()) {
  render(
    <DuoSettingsSheet
      open
      name="Kavya"
      muted={false}
      afterDark={afterDark}
      naming={NO_NAMING}
      onProposeName={vi.fn(async () => undefined)}
      onAnswerName={vi.fn(async () => undefined)}
      onSetBoard={vi.fn()}
      onClose={vi.fn()}
      onToggleMute={vi.fn()}
      onToggleAfterDark={onToggleAfterDark}
      onViewProfile={vi.fn()}
      onReport={vi.fn(async () => undefined)}
      onBlock={vi.fn()}
      onUnmatch={vi.fn()}
    />,
  );
  return onToggleAfterDark;
}

describe("the After dark switch in Duo settings", () => {
  it.each([
    [{ mine: false, theirs: false }, "Flirty games, just for you two. They show up only once you've both switched this on."],
    [{ mine: false, theirs: true }, "Kavya turned this on."],
    [{ mine: true, theirs: false }, "On for you. It shows up once Kavya switches it on too."],
    [{ mine: true, theirs: true }, "On for both of you. Either of you can switch it off."],
  ])("says where it stands: %o", (afterDark, line) => {
    open(afterDark);
    expect(screen.getByText("After dark")).toBeInTheDocument();
    expect(screen.getByText(line)).toBeInTheDocument();
  });

  it("is a real switch, for the viewer's own setting", () => {
    const toggle = open({ mine: false, theirs: true });
    const control = screen.getByRole("switch", { name: "After dark" });
    expect(control).toHaveAttribute("aria-checked", "false");
    fireEvent.click(control);
    expect(toggle).toHaveBeenCalledWith(true);
  });

  it("hints with words only: no badge, dot or count", () => {
    open({ mine: false, theirs: true });
    const row = screen.getByRole("switch", { name: "After dark" }).closest("label");
    expect(row).not.toBeNull();
    expect(row?.querySelector("[data-badge], .rounded-full:not([role=switch]):not([role=switch] *)")).toBeNull();
  });
});
