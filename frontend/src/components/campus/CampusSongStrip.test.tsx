import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { CampusSong } from "@/services";
import { CampusSongStrip } from "./CampusSongStrip";

const mocks = vi.hoisted(() => ({ playback: vi.fn() }));
vi.mock("@/services", () => ({ campusService: { playback: mocks.playback } }));

describe("CampusSongStrip", () => {
  it("shows cached YouTube song details without a play button", () => {
    const song: CampusSong = {
      source: "youtube",
      id: "Z9q7k2LmP4x",
      title: "Blue Skies",
      artist: "Paper Planes",
      artworkUrl: null,
      link: "https://www.youtube.com/watch?v=Z9q7k2LmP4x",
    };

    render(<CampusSongStrip postId="post-1" song={song} visibilityRatio={0} />);

    expect(screen.getByText("Blue Skies")).toBeInTheDocument();
    expect(screen.getByText("Paper Planes")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(mocks.playback).not.toHaveBeenCalled();
  });
});
