import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Chats from "./Chats";

const refreshMatches = vi.fn(async () => undefined);

vi.mock("@/state/useApp", () => ({
  useApp: () => ({ duos: [], refreshMatches }),
}));

function open() {
  render(
    <MemoryRouter>
      <Chats />
    </MemoryRouter>,
  );
}

describe("Chats", () => {
  beforeEach(() => refreshMatches.mockClear());

  it("says there are no conversations instead of loading for ever", async () => {
    // Having none is an answer. Treating an empty list as "still loading" left
    // every new student watching grey bars that never resolved.
    open();
    await waitFor(() => expect(screen.getByText("No conversations yet.")).toBeInTheDocument());
    expect(screen.queryByRole("status", { name: "Loading chats" })).not.toBeInTheDocument();
  });

  it("points them at the people they have matched with", async () => {
    open();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "See your matches" })).toBeInTheDocument(),
    );
  });
});
