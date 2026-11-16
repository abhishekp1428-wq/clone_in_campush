import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { WhoWatched } from "./WhoWatched";

const viewers = vi.fn();

vi.mock("@/services", () => ({ campusService: { viewers: (id: string) => viewers(id) } }));

function open(postId: string | null = "post-1") {
  render(
    <MemoryRouter>
      <WhoWatched postId={postId} onClose={vi.fn()} />
    </MemoryRouter>,
  );
}

describe("who watched your story", () => {
  beforeEach(() => viewers.mockReset());

  it("names them when the plan shows names", async () => {
    viewers.mockResolvedValue({
      total: 2,
      people: [
        { publicId: "a", name: "Meera Joshi", photoUrl: null },
        { publicId: "b", name: "Dev Sharma", photoUrl: null },
      ],
      namesShown: true,
    });
    open();
    expect(await screen.findByText("Meera Joshi")).toBeInTheDocument();
    expect(screen.getByText("Dev Sharma")).toBeInTheDocument();
  });

  it("gives the true number on Free, and offers the names", async () => {
    // The count is a real answer, not a withheld one: a student on Free is
    // told how many, just not who.
    viewers.mockResolvedValue({ total: 4, people: [], namesShown: false });
    open();
    expect(await screen.findByText("4 people watched")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "See plans" })).toBeInTheDocument();
  });

  it("says plainly when nobody has", async () => {
    viewers.mockResolvedValue({ total: 0, people: [], namesShown: true });
    open();
    expect(await screen.findByText("Nobody has watched this yet.")).toBeInTheDocument();
  });

  it("counts one person in the singular", async () => {
    viewers.mockResolvedValue({ total: 1, people: [], namesShown: false });
    open();
    expect(await screen.findByText("1 person watched")).toBeInTheDocument();
  });

  it("asks nothing until it is opened", async () => {
    open(null);
    await waitFor(() => expect(viewers).not.toHaveBeenCalled());
  });
});
