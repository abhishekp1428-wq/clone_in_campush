import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/services/api";
import { SongSearch } from "./SongSearch";

const browseSongs = vi.hoisted(() => vi.fn());
const searchSongs = vi.hoisted(() => vi.fn());
vi.mock("@/services/music/SongSearch", () => ({ browseSongs, searchSongs }));
vi.mock("@/services", () => ({ musicService: { catalog: () => [{ kind: "demo", id: "sample-1", title: "Sample track", artist: "Local", mood: "Calm", durationMs: 60_000 }] } }));

const apiError = (status: number) => new ApiError({ kind: "http", status, code: "failure", title: "Failed" });

describe("SongSearch service fallback", () => {
  beforeEach(() => { browseSongs.mockReset(); searchSongs.mockReset(); });

  it("shows sample tracks and the unavailable message only for a 503", async () => {
    browseSongs.mockRejectedValue(apiError(503));
    render(<SongSearch duoId="duo-1" queued={new Set()} onAdd={vi.fn()} />);
    expect(await screen.findByText("Music is unavailable right now. You can still pick a sample track.")).toBeInTheDocument();
    expect(screen.getByText("Sample track")).toBeInTheDocument();
  });

  it.each([apiError(500), new ApiError({ kind: "network", status: 0, code: "network", title: "Offline" })])("shows a retryable error without samples", async (error) => {
    browseSongs.mockRejectedValue(error);
    render(<SongSearch duoId="duo-1" queued={new Set()} onAdd={vi.fn()} />);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.queryByText("Sample track")).not.toBeInTheDocument();
  });

  it("retries browse after a normal failure", async () => {
    browseSongs.mockRejectedValueOnce(apiError(500)).mockResolvedValueOnce([]);
    render(<SongSearch duoId="duo-1" queued={new Set()} onAdd={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
    await waitFor(() => expect(browseSongs).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
