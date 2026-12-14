import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { storyGroups } from "@/lib/campus";
import type { CampusPost } from "@/services";
import { StoryViewer } from "./StoryViewer";

const HOUR = 3_600_000;

function story(id: string, author: string, overrides: Partial<CampusPost> = {}): CampusPost {
  return {
    id,
    author: { publicId: author, name: `${author} Rao`, photoUrl: null },
    photo: { id: `photo-${id}`, url: `/${id}.jpg`, thumbnailUrl: `/${id}-t.jpg`, width: 4, height: 5 },
    caption: `caption ${id}`,
    createdAt: Number(id) * 1000,
    expiresAt: 24 * HOUR,
    music: null,
    song: null,
    mine: false,
    likedByMe: false,
    likeCount: null,
    ...overrides,
  };
}

interface Clock {
  pause: ReturnType<typeof vi.fn>;
  play: ReturnType<typeof vi.fn>;
  cancel: ReturnType<typeof vi.fn>;
  onfinish: (() => void) | null;
  /** How long this story was given, which is the bar and the timer at once. */
  duration: number;
}

let clocks: Clock[] = [];
let htmlAnimateDescriptor: PropertyDescriptor | undefined;

/** The clock of the story on screen; finishing it is what a full bar does. */
const clock = () => clocks[clocks.length - 1] as Clock;
const finish = () => act(() => clock().onfinish?.());
const photo = (id: string, author: string) => screen.getByAltText(`${author}: caption ${id}`);
const loaded = (id: string, author: string) => fireEvent.load(photo(id, author));

const STAGE_WIDTH = 300;

function press(clientX: number) {
  const stage = screen.getByTestId("story-stage");
  fireEvent.pointerDown(stage, { clientX, clientY: 300, pointerId: 1, button: 0 });
  fireEvent.pointerUp(stage, { clientX, clientY: 300, pointerId: 1, button: 0 });
}

function setup(posts: CampusPost[], startWith: string, seen: string[] = []) {
  const props = {
    onClose: vi.fn(),
    onSeen: vi.fn(),
    onLike: vi.fn(),
    onPlay: vi.fn(),
    onSeeAgain: vi.fn(),
    onWhoWatched: vi.fn(),
    onMore: vi.fn(),
    onNearEnd: vi.fn(),
  };
  const view = render(
    <StoryViewer
      groups={storyGroups(posts, new Set(seen))}
      startWith={startWith}
      now={HOUR}
      {...props}
    />,
  );
  return { ...props, ...view };
}

beforeEach(() => {
  clocks = [];
  htmlAnimateDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "animate");
  HTMLElement.prototype.animate = vi.fn((frames, options) => {
    const created: Clock = {
      pause: vi.fn(),
      play: vi.fn(),
      cancel: vi.fn(),
      onfinish: null,
      duration: Number((options as KeyframeAnimationOptions | undefined)?.duration ?? 0),
    };
    // Only the progress bar's fill is the story's clock. framer-motion (from
    // v12) runs its own animations through element.animate too; those get an
    // answer but aren't counted.
    if (JSON.stringify(frames).includes("scaleX(0)")) clocks.push(created);
    return created as unknown as Animation;
  });
  Element.prototype.setPointerCapture = vi.fn();
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
    left: 0,
    top: 0,
    width: STAGE_WIDTH,
    height: 600,
    right: STAGE_WIDTH,
    bottom: 600,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  if (htmlAnimateDescriptor) Object.defineProperty(HTMLElement.prototype, "animate", htmlAnimateDescriptor);
  else Reflect.deleteProperty(HTMLElement.prototype, "animate");
});

describe("StoryViewer", () => {
  it("opens on the first story they haven't seen, with one bar per story", () => {
    setup([story("2", "Ana"), story("1", "Ana")], "Ana", ["1"]);
    expect(photo("2", "Ana")).toBeInTheDocument();
    expect(screen.getAllByTestId("story-bar")).toHaveLength(2);
  });

  it("waits for the photo before the clock starts, then counts it as seen", () => {
    const { onSeen } = setup([story("1", "Ana")], "Ana");
    expect(clocks).toHaveLength(0);
    expect(onSeen).not.toHaveBeenCalled();
    loaded("1", "Ana");
    expect(clocks).toHaveLength(1);
    expect(onSeen).toHaveBeenCalledWith(expect.objectContaining({ id: "1" }));
  });

  it("plays through a person's stories, then the next person's, then closes", async () => {
    const { onClose } = setup([story("1", "Ana"), story("2", "Ana"), story("3", "Ben")], "Ana");
    loaded("1", "Ana");
    finish();
    loaded("2", "Ana");
    finish();
    await screen.findByAltText("Ben: caption 3");
    loaded("3", "Ben");
    expect(onClose).not.toHaveBeenCalled();
    finish();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("taps forward on the right and back on the left", () => {
    setup([story("1", "Ana"), story("2", "Ana")], "Ana");
    press(STAGE_WIDTH - 10);
    expect(photo("2", "Ana")).toBeInTheDocument();
    press(10);
    expect(photo("1", "Ana")).toBeInTheDocument();
  });

  it("restarts the first story when tapped back from the very start", () => {
    setup([story("1", "Ana")], "Ana");
    loaded("1", "Ana");
    const first = clock();
    press(10);
    expect(first.cancel).toHaveBeenCalled();
    expect(clock()).not.toBe(first);
  });

  it("pauses while held and carries on when released, without skipping", () => {
    setup([story("1", "Ana"), story("2", "Ana")], "Ana");
    loaded("1", "Ana");
    const stage = screen.getByTestId("story-stage");
    fireEvent.pointerDown(stage, { clientX: 250, clientY: 300, pointerId: 1, button: 0 });
    expect(clock().pause).toHaveBeenCalled();

    vi.spyOn(performance, "now").mockReturnValue(performance.now() + 1000);
    fireEvent.pointerUp(stage, { clientX: 250, clientY: 300, pointerId: 1, button: 0 });
    expect(clock().play).toHaveBeenCalled();
    expect(photo("1", "Ana")).toBeInTheDocument();
  });

  it("stops the clock while a sheet is open over it", () => {
    const posts = [story("1", "Ana")];
    const groups = storyGroups(posts, new Set());
    const handlers = {
      onClose: vi.fn(),
      onSeen: vi.fn(),
      onLike: vi.fn(),
      onPlay: vi.fn(),
      onSeeAgain: vi.fn(),
      onWhoWatched: vi.fn(),
      onMore: vi.fn(),
      onNearEnd: vi.fn(),
    };
    const { rerender } = render(
      <StoryViewer groups={groups} startWith="Ana" now={HOUR} {...handlers} />,
    );
    loaded("1", "Ana");
    rerender(<StoryViewer groups={groups} startWith="Ana" now={HOUR} paused {...handlers} />);
    expect(clock().pause).toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(handlers.onClose).not.toHaveBeenCalled();
  });

  it("swipes down to close and sideways to the next person", async () => {
    const posts = [story("1", "Ana"), story("2", "Ben")];
    const { onClose } = setup(posts, "Ana");
    const stage = screen.getByTestId("story-stage");

    fireEvent.pointerDown(stage, { clientX: 150, clientY: 100, pointerId: 1, button: 0 });
    fireEvent.pointerMove(stage, { clientX: 40, clientY: 105, pointerId: 1 });
    fireEvent.pointerUp(stage, { clientX: 40, clientY: 105, pointerId: 1, button: 0 });
    await screen.findByAltText("Ben: caption 2");

    await waitFor(() => expect(screen.getAllByTestId("story-stage")).toHaveLength(1));
    const next = screen.getByTestId("story-stage");
    fireEvent.pointerDown(next, { clientX: 150, clientY: 100, pointerId: 1, button: 0 });
    fireEvent.pointerMove(next, { clientX: 150, clientY: 300, pointerId: 1 });
    fireEvent.pointerUp(next, { clientX: 150, clientY: 300, pointerId: 1, button: 0 });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("works from the keyboard", () => {
    const { onClose } = setup([story("1", "Ana"), story("2", "Ana")], "Ana");
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(photo("2", "Ana")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(photo("1", "Ana")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("lets you like someone else's story or ask them to play", () => {
    const { onLike, onPlay } = setup([story("1", "Ana")], "Ana");
    fireEvent.click(screen.getByRole("button", { name: "Like" }));
    expect(onLike).toHaveBeenCalledWith(expect.objectContaining({ id: "1" }), true);
    fireEvent.click(screen.getByRole("button", { name: "Play with Ana" }));
    expect(onPlay).toHaveBeenCalledWith(expect.objectContaining({ id: "1" }));
    expect(screen.queryByText(/only you see this/)).not.toBeInTheDocument();
  });

  it("shows your own story's likes to you alone, with nothing to like", () => {
    setup([story("1", "Me", { mine: true, likeCount: 3 })], "Me");
    expect(screen.getByText(/3 likes · only you see this/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Like" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Play with/ })).not.toBeInTheDocument();
  });

  it("asks for more of the feed when the last person is close", () => {
    const { onNearEnd } = setup([story("1", "Ana"), story("2", "Ben")], "Ana");
    expect(onNearEnd).toHaveBeenCalled();
  });

  it("closes when the person it's showing is gone", async () => {
    const handlers = {
      onClose: vi.fn(),
      onSeen: vi.fn(),
      onLike: vi.fn(),
      onPlay: vi.fn(),
      onSeeAgain: vi.fn(),
      onWhoWatched: vi.fn(),
      onMore: vi.fn(),
      onNearEnd: vi.fn(),
    };
    const posts = [story("1", "Ana"), story("2", "Ben")];
    const { rerender } = render(
      <StoryViewer groups={storyGroups(posts, new Set())} startWith="Ana" now={HOUR} {...handlers} />,
    );
    rerender(
      <StoryViewer
        groups={storyGroups(posts.slice(1), new Set())}
        startWith="Ana"
        now={HOUR}
        {...handlers}
      />,
    );
    await waitFor(() => expect(handlers.onClose).toHaveBeenCalled());
  });
});

describe("a story that is a video", () => {
  const clip = (durationMs: number | null) =>
    story("1", "Ana", {
      photo: {
        id: "photo-1",
        url: "/1.jpg",
        thumbnailUrl: "/1-t.jpg",
        width: 4,
        height: 5,
        videoUrl: "/1.mp4",
        durationMs,
      },
    });
  const video = () => screen.getByLabelText("Ana: caption 1") as HTMLVideoElement;
  const ready = () => fireEvent.loadedData(video());

  it("runs for as long as the video, not the five seconds a photo gets", () => {
    // Cutting a twenty second video off at five is worse than not taking video.
    setup([clip(18_000)], "Ana");
    ready();
    expect(clock().duration).toBe(18_000);
  });

  it("still gives a photo its five seconds", () => {
    setup([story("1", "Ana")], "Ana");
    loaded("1", "Ana");
    expect(clock().duration).toBe(5_000);
  });

  it("never holds the screen longer than a video is allowed to be", () => {
    // Whatever length a server claims.
    setup([clip(600_000)], "Ana");
    ready();
    expect(clock().duration).toBe(31_000);
  });

  it("falls back to a photo's run when the length is missing", () => {
    setup([clip(null)], "Ana");
    ready();
    expect(clock().duration).toBe(5_000);
  });

  it("holds its sound back until it is asked for", () => {
    setup([clip(8_000)], "Ana");
    ready();
    expect(video().muted).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Turn sound on" }));
    expect(video().muted).toBe(false);
  });

  const withTrack = () =>
    story("1", "Ana", {
      photo: {
        id: "photo-1",
        url: "/1.jpg",
        thumbnailUrl: "/1-t.jpg",
        width: 4,
        height: 5,
        videoUrl: "/1.mp4",
        durationMs: 8_000,
      },
      music: {
        id: "t1",
        title: "Kesariya",
        artist: "Arijit Singh",
        url: "/t.mp3",
        durationMs: 200_000,
        startMs: 0,
      },
    });

  it("starts a track playing, because its author chose it", () => {
    setup([withTrack()], "Ana");
    ready();
    expect(screen.getByRole("button", { name: "Turn sound off" })).toBeInTheDocument();
  });

  it("lets a track be silenced, and actually stops it", () => {
    // A story that starts playing music nobody can stop is worse than one
    // that never played any. `pause` is the music's, not the video's: the
    // video is only paused when the story itself is held.
    const stopped = vi.spyOn(HTMLMediaElement.prototype, "pause");
    setup([withTrack()], "Ana");
    ready();
    stopped.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Turn sound off" }));
    expect(screen.getByRole("button", { name: "Turn sound on" })).toBeInTheDocument();
    expect(stopped).toHaveBeenCalled();
  });

  it("keeps the video silent under a track, whichever way the control is set", () => {
    setup([withTrack()], "Ana");
    ready();
    expect(video().muted).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Turn sound off" }));
    expect(video().muted).toBe(true);
  });

  it("has nothing to unmute on a photo", () => {
    setup([story("1", "Ana")], "Ana");
    loaded("1", "Ana");
    expect(screen.queryByRole("button", { name: "Turn sound on" })).not.toBeInTheDocument();
  });
});
