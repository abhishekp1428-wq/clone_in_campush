import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { UNKNOWN_PRESENCE } from "@/lib/duo";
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

  it("says where the game stands at the right, and keeps the title in the middle of three", () => {
    shell({ aside: "Round 3" });
    const header = screen.getByRole("banner");
    // Leave | the game's name | where it stands and the menu: the two sides share the width.
    expect(header.children).toHaveLength(3);
    const [, title, right] = [...header.children];
    expect(title).toHaveTextContent("Book Cricket");
    expect(right).toHaveTextContent("Round 3");
    expect(right).toContainElement(screen.getByRole("button", { name: "Game menu" }));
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
