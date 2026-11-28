import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { DUO_FAQ } from "@/config/duoFaq";
import Help from "./Help";

function open() {
  render(
    <MemoryRouter>
      <Help />
    </MemoryRouter>,
  );
}

describe("Help, Duos", () => {
  it("shows each shared Duo question once", () => {
    open();
    for (const { q } of DUO_FAQ) {
      expect(screen.getAllByText(q)).toHaveLength(1);
    }
  });

  it("no longer asks who can see a Duo separately", () => {
    open();
    expect(screen.queryByText("Who can see our Duo?")).not.toBeInTheDocument();
  });

  it("describes a Duo as the games, rooms, conversation and moments", () => {
    open();
    expect(
      screen.getByText(
        "The private space you share with a match: games to play together, live or one move at a time, rooms for music, films and planning a first hangout, your conversation, and the moments you keep along the way.",
      ),
    ).toBeInTheDocument();
  });
});
