import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MusicTrack } from "@/services";
import { MusicPicker } from "./MusicPicker";

// A plain function rather than a vi.fn: a mock records what it returned by
// attaching its own handler to the promise, and for a rejected one that
// derived promise is itself unhandled, which fails the run.
let catalogue: () => Promise<MusicTrack[]>;
let asked = 0;

vi.mock("@/services", () => ({
  campusService: {
    music: () => {
      asked += 1;
      return catalogue();
    },
  },
}));

const kesariya: MusicTrack = {
  id: "t1",
  title: "Kesariya",
  artist: "Arijit Singh",
  url: "/kesariya.mp3",
  durationMs: 200_000,
};
const apna: MusicTrack = {
  id: "t2",
  title: "Apna Bana Le",
  artist: "Sachin-Jigar",
  url: "/apna.mp3",
  durationMs: 180_000,
};

function picker(chosen: MusicTrack | null = null) {
  const onChoose = vi.fn();
  render(<MusicPicker chosen={chosen} onChoose={onChoose} />);
  return { onChoose };
}

describe("choosing music for a post", () => {
  beforeEach(() => {
    asked = 0;
    catalogue = async () => [kesariya, apna];
  });

  it("offers nothing at all when nothing is licensed", async () => {
    // An empty catalogue is the honest answer: better no button than a button
    // with nothing behind it.
    catalogue = async () => [];
    picker();
    await waitFor(() => expect(asked).toBe(1));
    expect(screen.queryByText("Add music")).not.toBeInTheDocument();
  });

  it("offers nothing when the catalogue cannot be read either", async () => {
    catalogue = () => Promise.reject(new Error("offline"));
    picker();
    await waitFor(() => expect(asked).toBe(1));
    expect(screen.queryByText("Add music")).not.toBeInTheDocument();
  });

  it("sets the post to a track that is picked", async () => {
    const { onChoose } = picker();
    fireEvent.click(await screen.findByText("Add music"));
    fireEvent.click(screen.getByText("Apna Bana Le"));
    expect(onChoose).toHaveBeenCalledWith(apna);
  });

  it("names the track it is set to, and lets it be taken off", async () => {
    const { onChoose } = picker(kesariya);
    expect(await screen.findByText("Kesariya · Arijit Singh")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remove music" }));
    expect(onChoose).toHaveBeenCalledWith(null);
  });

  it("plays a track before it is picked, and only one at a time", async () => {
    picker();
    fireEvent.click(await screen.findByText("Add music"));
    fireEvent.click(screen.getByRole("button", { name: "Play Kesariya" }));
    expect(screen.getByRole("button", { name: "Stop Kesariya" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Play Apna Bana Le" }));
    expect(screen.getByRole("button", { name: "Play Kesariya" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Stop Apna Bana Le" })).toBeInTheDocument();
  });

  it("asks for the catalogue once, not once per render", async () => {
    picker();
    await waitFor(() => expect(asked).toBe(1));
    expect(asked).toBe(1);
  });
});
