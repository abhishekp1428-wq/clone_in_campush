import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { profileCache } from "@/services";
import { EMPTY_CONVERSATION, newDuo } from "@/state/duo/model";
import { discoveryCard } from "@/test/fixtures";
import type { Duo } from "@/types";
import Chats from "./Chats";

const refreshMatches = vi.fn(async () => undefined);
const app = vi.hoisted(() => ({ duos: [] as Duo[] }));

vi.mock("@/state/useApp", () => ({
  useApp: () => ({ duos: app.duos, refreshMatches, clock: 0, deletedPartnerDuos: new Set() }),
}));

function open() {
  render(
    <MemoryRouter>
      <Chats />
    </MemoryRouter>,
  );
}

describe("Chats", () => {
  beforeEach(() => {
    refreshMatches.mockClear();
    app.duos = [];
  });

  it("says there are no conversations instead of loading for ever", async () => {
    // Having none is an answer. Treating an empty list as "still loading" left
    // every new student watching grey bars that never resolved.
    open();
    await waitFor(() => expect(screen.getByText("No conversations yet.")).toBeInTheDocument());
    expect(screen.queryByRole("status", { name: "Loading chats" })).not.toBeInTheDocument();
  });

  it("draws each conversation's face from the photo's small copy, loaded as the list scrolls", () => {
    const { profile } = discoveryCard("person-1", "Kavya");
    profileCache.remember(profile);
    app.duos = [
      { ...newDuo("duo-1", profile.id, 1), conversation: { ...EMPTY_CONVERSATION, lastSeq: 3 } },
    ];
    open();
    const face = document.querySelector("li img");
    expect(face?.getAttribute("src")).toBe(profile.thumbnails[0]);
    expect(face?.getAttribute("src")).not.toBe(profile.photos[0]);
    expect(face?.getAttribute("loading")).toBe("lazy");
  });

  it("points them at the people they have matched with", async () => {
    open();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "See your matches" })).toBeInTheDocument(),
    );
  });
});
