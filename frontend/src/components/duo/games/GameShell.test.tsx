import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { UNKNOWN_PRESENCE } from "@/lib/duo";
import { afterLayout, layOut } from "@/test/layout";
import type { DuoPresence } from "@/types";
import { GameShell } from "./GameShell";
import { ResultStub } from "./ResultStub";

const partner = { role: "them" as const, name: "Kavya", photo: undefined };

function shell({
  presence = UNKNOWN_PRESENCE,
  menu = true,
  aside,
}: { presence?: DuoPresence; menu?: boolean; aside?: string } = {}) {
  const onClose = vi.fn();
  const onEnd = vi.fn();
  render(
    <GameShell
      title="Book Cricket"
      kind="book_cricket"
      partner={partner}
      presence={presence}
      onClose={onClose}
      menu={menu ? { onEnd } : undefined}
      aside={aside}
    >
      <p>The book</p>
    </GameShell>,
  );
  return { onClose, onEnd };
}

describe("the game shell", () => {
  it("has the game's name, centred, and an × to leave", () => {
    const { onClose } = shell();
    expect(screen.getByText("Book Cricket")).toBeInTheDocument();
    expect(screen.getByText("The book")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Leave the game" }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("ends the game only once you've confirmed, and says it won't count", () => {
    const { onEnd } = shell();
    const more = screen.getByRole("button", { name: "Game menu" });
    expect(more).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(more);
    expect(more).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(screen.getByRole("button", { name: "End game" }));
    expect(onEnd).not.toHaveBeenCalled();
    expect(screen.getByText("End this game? It won't count.")).toBeInTheDocument();
    // Side by side while both fit whole; at large text one goes under the other, never "End gam/e".
    const answers = screen.getByRole("button", { name: "Keep playing" });
    expect(answers.parentElement).toHaveClass("flex-wrap");
    expect(answers).toHaveClass("whitespace-nowrap");
    fireEvent.click(screen.getByRole("button", { name: "End game" }));
    expect(onEnd).toHaveBeenCalledOnce();
    expect(screen.queryByText("End this game? It won't count.")).not.toBeInTheDocument();
  });

  it("keeps playing when you change your mind", () => {
    const { onEnd } = shell();
    fireEvent.click(screen.getByRole("button", { name: "Game menu" }));
    fireEvent.click(screen.getByRole("button", { name: "End game" }));
    fireEvent.click(screen.getByRole("button", { name: "Keep playing" }));
    expect(onEnd).not.toHaveBeenCalled();
    expect(screen.queryByText("End this game? It won't count.")).not.toBeInTheDocument();
  });

  it("closes the menu on Escape", () => {
    shell();
    fireEvent.click(screen.getByRole("button", { name: "Game menu" }));
    fireEvent.keyDown(screen.getByRole("button", { name: "End game" }), { key: "Escape" });
    expect(screen.queryByRole("button", { name: "End game" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Game menu" })).toHaveFocus();
  });

  it("has no menu when there's nothing to end", () => {
    shell({ menu: false });
    expect(screen.queryByRole("button", { name: "Game menu" })).not.toBeInTheDocument();
  });

  it("says where the game stands, on one line, and keeps the title in the middle of three", () => {
    shell({ aside: "Round 3" });
    const grid = screen.getByRole("banner").firstElementChild as HTMLElement;
    // Leave | the game's name | the menu, the two sides sharing the width.
    expect(grid).toHaveClass("grid-cols-[1fr_minmax(0,max-content)_1fr]");
    expect(screen.getByText("Book Cricket")).toHaveClass("truncate");
    // One "Round 3", never wrapped: at the right with room, under the name without.
    const aside = screen.getByText("Round 3");
    expect(aside).toHaveClass("whitespace-nowrap", "[grid-area:aside]", "group-data-[wide]/shell:[grid-area:side]");
    expect(grid.className).toContain("'close_title_side'_'close_aside_side'");
    expect(grid).toContainElement(screen.getByRole("button", { name: "Game menu" }));
  });

  it("has room beside the name on a 360px phone at normal text, and not at Android's 200% text", async () => {
    layOut(332);
    shell({ aside: "Round 3" });
    await afterLayout();
    expect(screen.getByRole("banner")).toHaveAttribute("data-wide");
    cleanup();
    layOut(332, 32);
    shell({ aside: "Round 3" });
    await afterLayout();
    expect(screen.getByRole("banner")).not.toHaveAttribute("data-wide");
    document.documentElement.style.fontSize = "";
  });

  it("keeps one row when there's nothing to say beside the name", () => {
    shell();
    const grid = screen.getByRole("banner").firstElementChild as HTMLElement;
    expect(grid.className).not.toContain("close_aside_side");
  });

  it("shows when the other person is in the game with you", () => {
    shell({ presence: { state: "in_activity", room: "games", activity: "book_cricket" } });
    expect(screen.getByText("Kavya's here")).toBeInTheDocument();
  });
});

describe("the result stub", () => {
  it("is a stub with the result on it", () => {
    render(<ResultStub title="Kavya won" line="Book Cricket · 23 to 22 · 20 Nov" tone="gold" />);
    const title = screen.getByText("Kavya won");
    expect(screen.getByText("Book Cricket · 23 to 22 · 20 Nov")).toBeInTheDocument();
    expect(title.closest(".stub")).toHaveClass("bg-marigold");
  });

  it("can be plain paper", () => {
    render(<ResultStub title="A draw" line="Stone Paper Scissors · 3–3" tone="paper" />);
    expect(screen.getByText("A draw").closest(".stub")).toHaveClass("bg-paper");
  });
});
