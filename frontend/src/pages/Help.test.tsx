import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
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

describe("Help, paying", () => {
  const IPHONE =
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 CampusCrush/8";

  it("says where to buy a plan and how the payment works", () => {
    open();
    expect(screen.getByText(/is where you buy a plan/)).toBeInTheDocument();
    expect(screen.getByText(/You pay through Google Play/)).toBeInTheDocument();
  });

  it("in the iOS app, which sells nothing, doesn't point anywhere else to pay", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(IPHONE);
    try {
      open();
      expect(screen.getByText(/shows what you have left\.$/)).toBeInTheDocument();
      expect(screen.queryByText(/where you buy a plan/)).not.toBeInTheDocument();
      expect(screen.queryByText(/Google Play/)).not.toBeInTheDocument();
    } finally {
      vi.restoreAllMocks();
    }
  });
});
