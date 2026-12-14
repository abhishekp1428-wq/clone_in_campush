import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CampusSong } from "@/services";
import { CampusSongPicker } from "./CampusSongPicker";

const mocks = vi.hoisted(() => ({
  browse: vi.fn(),
  searchSongs: vi.fn<(...args: unknown[]) => Promise<CampusSong[]>>(),
  resolveSong: vi.fn<(...args: unknown[]) => Promise<CampusSong>>(),
}));

vi.mock("@/services", () => ({ campusService: mocks }));
vi.mock("@/services/api", () => ({ api: { get: (...args: unknown[]) => mocks.browse(...args) }, isApiError: () => false }));

const itunesSong: CampusSong = {
  source: "itunes",
  id: "123",
  title: "First Song",
  artist: "First Artist",
  artworkUrl: null,
  link: "https://music.apple.com/song/123",
  startSec: 0,
  previewUrl: "https://audio-ssl.itunes.apple.com/preview.m4a",
};
const secondSong: CampusSong = {
  ...itunesSong,
  id: "456",
  title: "Second Song",
  previewUrl: "https://audio-ssl.itunes.apple.com/second.m4a",
};
const youtubeSong: CampusSong = {
  source: "youtube",
  id: "Z9q7k2LmP4x",
  title: "Video Song",
  artist: "Video Artist",
  artworkUrl: null,
  link: "https://youtube.com/watch?v=Z9q7k2LmP4x",
  startSec: 0,
};

function openPicker(onChoose = vi.fn()) {
  render(<CampusSongPicker chosen={null} onChoose={onChoose} />);
  fireEvent.click(screen.getByRole("button", { name: "Music" }));
  fireEvent.change(screen.getByRole("searchbox", { name: "Search songs or artists" }), {
    target: { value: "song" },
  });
  return onChoose;
}

describe("Campus post song previews", () => {
  let pauseAudio: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    mocks.browse.mockReset().mockResolvedValue({
      sections: [{
        id: "trending-india",
        title: "Trending in India",
        tracks: [{ ...itunesSong, title: "Browse Song", artist: "Browse Artist" }],
      }],
    });
    mocks.searchSongs.mockReset().mockResolvedValue([itunesSong, secondSong]);
    mocks.resolveSong.mockReset().mockResolvedValue(youtubeSong);
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    pauseAudio = vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    delete window.YT;
  });

  it("plays only one iTunes preview at a time", async () => {
    openPicker();
    fireEvent.click(await screen.findByRole("button", { name: "Play First Song preview" }));
    await waitFor(() => expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "Play Second Song preview" }));
    await waitFor(() => expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(2));
    expect(pauseAudio).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Pause Second Song preview" })).toBeInTheDocument();
  });

  it("shows browse sections when opened, then replaces them with search results", async () => {
    render(<CampusSongPicker chosen={null} onChoose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Music" }));
    expect(await screen.findByRole("heading", { name: "Trending in India" })).toBeInTheDocument();
    expect(screen.getByText("Browse Song")).toBeInTheDocument();

    fireEvent.change(screen.getByRole("searchbox", { name: "Search songs or artists" }), {
      target: { value: "song" },
    });
    expect(await screen.findByText("First Song")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Trending in India" })).not.toBeInTheDocument();

    fireEvent.change(screen.getByRole("searchbox", { name: "Search songs or artists" }), {
      target: { value: "" },
    });
    expect(await screen.findByRole("heading", { name: "Trending in India" })).toBeInTheDocument();
    expect(screen.getByText("Browse Song")).toBeInTheDocument();
  });

  it("stops playback when the picker closes", async () => {
    const onChoose = openPicker();
    fireEvent.click(await screen.findByRole("button", { name: "Play First Song preview" }));
    await waitFor(() => expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(pauseAudio).toHaveBeenCalled();
    expect(onChoose).not.toHaveBeenCalled();
  });

  it("selecting a result starts its preview on the first tap", async () => {
    const onChoose = openPicker();
    fireEvent.click(await screen.findByRole("button", { name: "Select First Song" }));
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
    expect(pauseAudio).not.toHaveBeenCalled();
    expect(onChoose).toHaveBeenCalledWith(expect.objectContaining({ id: "123" }));
  });

  it("keeps the same preview playing while the song is selected", async () => {
    const onChoose = vi.fn();
    function Composer() {
      const [chosen, setChosen] = useState<CampusSong | null>(null);
      return <CampusSongPicker chosen={chosen} onChoose={(song) => { onChoose(song); setChosen(song); }} />;
    }
    render(<Composer />);
    fireEvent.click(screen.getByRole("button", { name: "Music" }));
    fireEvent.change(screen.getByRole("searchbox", { name: "Search songs or artists" }), {
      target: { value: "song" },
    });
    fireEvent.click(await screen.findByRole("button", { name: "Play First Song preview" }));
    await waitFor(() => expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1));
    const pausesBeforeSelect = pauseAudio.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Select First Song" }));
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
    expect(pauseAudio.mock.calls.length).toBe(pausesBeforeSelect);
    expect(onChoose).toHaveBeenCalledWith(expect.objectContaining({ id: "123" }));
    expect(screen.getByRole("button", { name: "Pause selected song: First Song" })).toBeInTheDocument();
  });

  it("uses the first chip tap to play and toggles pause and resume", async () => {
    render(<CampusSongPicker chosen={itunesSong} onChoose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Play selected song: First Song" }));
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Pause selected song: First Song" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Pause selected song: First Song" }));
    expect(pauseAudio).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Play selected song: First Song" }));
    await waitFor(() => expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(2));
  });

  it("shows Tap to play after an autoplay block and retries on the next gesture", async () => {
    vi.mocked(HTMLMediaElement.prototype.play)
      .mockRejectedValueOnce(new Error("autoplay blocked"))
      .mockResolvedValue();
    render(<CampusSongPicker chosen={itunesSong} onChoose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Play selected song: First Song" }));
    expect(await screen.findByText("Tap to play")).toBeInTheDocument();
    expect(screen.queryByText("Preview unavailable")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tap to play selected song: First Song" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Pause selected song: First Song" })).toBeInTheDocument());
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(2);
  });

  it("stops the preview when the selected song is removed", async () => {
    function Composer() {
      const [chosen, setChosen] = useState<CampusSong | null>(null);
      return <CampusSongPicker chosen={chosen} onChoose={setChosen} />;
    }
    render(<Composer />);
    fireEvent.click(screen.getByRole("button", { name: "Music" }));
    fireEvent.change(screen.getByRole("searchbox", { name: "Search songs or artists" }), {
      target: { value: "song" },
    });
    fireEvent.click(await screen.findByRole("button", { name: "Select First Song" }));
    await waitFor(() => expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "Remove selected song" }));
    expect(pauseAudio).toHaveBeenCalled();
  });

  it("shows an unavailable message when an iTunes result has no preview URL", async () => {
    mocks.searchSongs.mockResolvedValue([{ ...itunesSong, previewUrl: null }]);
    openPicker();
    fireEvent.click(await screen.findByRole("button", { name: "Play First Song preview" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Preview not available for First Song" })).toBeInTheDocument());
    expect(await screen.findByText("Preview not available")).toBeInTheDocument();
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
  });

  it("restarts a YouTube preview at the updated start time", async () => {
    const players: Array<{ options: PlayerOptions; target: FakePlayer }> = [];
    const destroyPlayer = vi.fn();
    class FakePlayer {
      state = 0;
      readonly options: PlayerOptions;
      constructor(_host: HTMLElement, options: PlayerOptions) {
        this.options = options;
        players.push({ options, target: this });
        queueMicrotask(() => options.events.onReady({ target: this }));
      }
      playVideo() {
        this.state = 1;
        this.options.events.onStateChange({ data: 1 });
      }
      pauseVideo() {}
      stopVideo() {}
      destroy() { destroyPlayer(); }
      getPlayerState() { return this.state; }
    }
    window.YT = {
      Player: FakePlayer as unknown as NonNullable<Window["YT"]>["Player"],
      PlayerState: { PLAYING: 1, ENDED: 0 },
    };

    const onChoose = vi.fn();
    render(<CampusSongPicker chosen={null} onChoose={onChoose} />);
    fireEvent.click(screen.getByRole("button", { name: "Music" }));
    fireEvent.change(screen.getByLabelText("Paste YouTube link"), {
      target: { value: youtubeSong.link },
    });
    fireEvent.click(screen.getByRole("button", { name: "Preview link" }));
    await waitFor(() => expect(players).toHaveLength(1));
    expect(players.at(0)!.options.playerVars).toMatchObject({ start: 0, end: 30 });

    fireEvent.change(screen.getByRole("textbox", { name: "YouTube start time (mm:ss)" }), {
      target: { value: "1:20" },
    });
    await waitFor(() => expect(players).toHaveLength(2));
    expect(players.at(1)!.options.playerVars).toMatchObject({ start: 80, end: 110 });
    expect(destroyPlayer).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Select Video Song" }));
    expect(onChoose).toHaveBeenCalledWith(expect.objectContaining({ id: youtubeSong.id, startSec: 80 }));
    expect(players).toHaveLength(2);
    expect(destroyPlayer).toHaveBeenCalledTimes(1);
  });
});

interface FakePlayer {
  state: number;
  options: PlayerOptions;
  playVideo(): void;
  pauseVideo(): void;
  stopVideo(): void;
  destroy(): void;
  getPlayerState(): number;
}
interface PlayerOptions {
  videoId: string;
  playerVars: Record<string, number>;
  events: {
    onReady: (event: { target: FakePlayer }) => void;
    onStateChange: (event: { data: number }) => void;
    onError: () => void;
  };
}
