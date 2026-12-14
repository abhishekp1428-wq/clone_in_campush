import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CampusPost } from "@/services";
import { PhotoCropper } from "./PhotoCropper";
import { PhotoViewer } from "./PhotoViewer";
import { PostCard } from "./PostCard";

const post: CampusPost = {
  id: "1",
  author: { publicId: "ana", name: "Ana Rao", photoUrl: null },
  photo: { id: "p1", url: "/p.jpg", thumbnailUrl: "/t.jpg", width: 1600, height: 900 },
  caption: "golden hour",
  createdAt: 0,
  expiresAt: 3_600_000,
  mine: false,
  music: null,
  song: null,
  likedByMe: false,
  likeCount: null,
};

function card(overrides: Partial<CampusPost> = {}) {
  const handlers = {
    onLike: vi.fn(),
    onPlay: vi.fn(),
    onSeeAgain: vi.fn(),
    onMore: vi.fn(),
    onView: vi.fn(),
  };
  render(<PostCard post={{ ...post, ...overrides }} now={1000} {...handlers} />);
  return handlers;
}

function tap(element: Element) {
  fireEvent.pointerDown(element, { clientX: 50, clientY: 50, button: 0 });
  fireEvent.pointerUp(element, { clientX: 50, clientY: 50, button: 0 });
}

describe("a post's photo", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows every photo at the same shape, whatever its own", () => {
    card();
    const frame = screen.getByTestId("post-photo");
    expect(frame.style.aspectRatio).toBe("0.8 / 1");
    expect(screen.getByAltText("Ana: golden hour")).toHaveClass("object-cover");
  });

  it("opens the whole photo on a tap", () => {
    const { onView, onLike } = card();
    tap(screen.getByTestId("post-photo"));
    expect(onView).not.toHaveBeenCalled();
    vi.advanceTimersByTime(400);
    expect(onView).toHaveBeenCalledTimes(1);
    expect(onLike).not.toHaveBeenCalled();
  });

  it("a double tap still likes, and doesn't open anything", () => {
    const { onView, onLike } = card();
    const photo = screen.getByTestId("post-photo");
    tap(photo);
    vi.advanceTimersByTime(100);
    tap(photo);
    vi.advanceTimersByTime(600);
    expect(onLike).toHaveBeenCalledWith(expect.objectContaining({ id: "1" }), true);
    expect(onView).not.toHaveBeenCalled();
  });

  it("can be opened without tapping the photo", () => {
    const { onView } = card();
    fireEvent.click(screen.getByRole("button", { name: "View the full photo" }));
    expect(onView).toHaveBeenCalledTimes(1);
  });

  it("shows the cached song strip only when the post has one", () => {
    card({
      song: {
        source: "itunes",
        id: "1789012345",
        title: "Window Seat",
        artist: "Mira Vale",
        artworkUrl: null,
        previewUrl: null,
        link: "https://music.apple.com/us/song/window-seat/1789012345",
      },
    });
    expect(screen.getByText("Window Seat")).toBeInTheDocument();
    expect(screen.getByText("Mira Vale")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Play Window Seat" })).toBeDisabled();
  });

  it("keeps the card unchanged when no song is attached", () => {
    card({ song: null });
    expect(screen.queryByRole("button", { name: "Play Window Seat" })).not.toBeInTheDocument();
  });
});

describe("the full photo", () => {
  it("shows all of it and closes", () => {
    const onClose = vi.fn();
    render(<PhotoViewer post={post} onClose={onClose} />);
    expect(screen.getByAltText("Ana: golden hour")).toHaveClass("object-contain");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});

describe("cropping", () => {
  const source = new Blob(["photo"], { type: "image/jpeg" });

  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => "blob:photo");
    URL.revokeObjectURL = vi.fn();
    Element.prototype.setPointerCapture = vi.fn();
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      width: 400,
      height: 500,
      right: 400,
      bottom: 500,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function open() {
    const handlers = { onCancel: vi.fn(), onDone: vi.fn() };
    render(<PhotoCropper source={source} {...handlers} />);
    const image = screen.getByAltText("The photo you're cropping");
    Object.defineProperty(image, "naturalWidth", { value: 2000 });
    Object.defineProperty(image, "naturalHeight", { value: 1000 });
    fireEvent.load(image);
    return { ...handlers, image };
  }

  it("crops the middle of the photo at the feed's shape if nothing is moved", () => {
    const { onDone } = open();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(onDone).toHaveBeenCalledWith({ x: 600, y: 0, width: 800, height: 1000 }, []);
  });

  it("follows a drag", () => {
    const { onDone } = open();
    const frame = screen.getByTestId("crop-frame");
    fireEvent.pointerDown(frame, { pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(frame, { pointerId: 1, clientX: 200, clientY: 100 });
    fireEvent.pointerUp(frame, { pointerId: 1, clientX: 200, clientY: 100 });
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(onDone).toHaveBeenCalledWith(expect.objectContaining({ x: 400 }), []);
  });

  it("zooms with the slider", () => {
    const { onDone } = open();
    fireEvent.change(screen.getByRole("slider", { name: "Zoom" }), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(onDone).toHaveBeenCalledWith({ x: 800, y: 250, width: 400, height: 500 }, []);
  });

  it("zooms with a pinch", () => {
    const { onDone } = open();
    const frame = screen.getByTestId("crop-frame");
    fireEvent.pointerDown(frame, { pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerDown(frame, { pointerId: 2, clientX: 200, clientY: 100 });
    fireEvent.pointerMove(frame, { pointerId: 2, clientX: 300, clientY: 100 });
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(onDone).toHaveBeenCalledWith(expect.objectContaining({ width: 400, height: 500 }), []);
  });

  it("can be cancelled", () => {
    const { onCancel, onDone } = open();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onDone).not.toHaveBeenCalled();
  });
});

describe("a post that is a video", () => {
  const clip: CampusPost = {
    ...post,
    photo: { ...post.photo, videoUrl: "/clip.mp4", durationMs: 8_000 },
  };
  const track = {
    id: "t1",
    title: "Kesariya",
    artist: "Arijit Singh",
    url: "/t.mp3",
    durationMs: 200_000,
    startMs: 15_000,
  };
  const player = () => screen.getByLabelText("Ana: golden hour") as HTMLVideoElement;

  it("plays the video, with the poster frame under it until it does", () => {
    card(clip);
    expect(player().tagName).toBe("VIDEO");
    expect(player().poster).toContain("/p.jpg");
    expect(player().loop).toBe(true);
  });

  it("starts silent, and gives the sound to whoever asks for it", () => {
    // A feed that makes noise on its own is a feed people scroll past with
    // the phone face down.
    card(clip);
    expect(player().muted).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Turn sound on" }));
    expect(player().muted).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Turn sound off" }));
    expect(player().muted).toBe(true);
  });

  it("has nothing to turn on for a photo with no track", () => {
    card();
    expect(screen.queryByRole("button", { name: "Turn sound on" })).not.toBeInTheDocument();
  });

  it("names the track a post is set to", () => {
    // Otherwise a post with music looks silent in a feed scrolled muted, and
    // nobody ever finds out there was any.
    card({ ...clip, music: track });
    expect(screen.getByText("Kesariya · Arijit Singh")).toBeInTheDocument();
  });

  it("keeps the video silent under a track, because the track is the sound", () => {
    card({ ...clip, music: track });
    fireEvent.click(screen.getByRole("button", { name: "Turn sound on" }));
    expect(player().muted).toBe(true);
  });

  it("offers a photo post's track too, so it can be heard at all", () => {
    card({ ...post, music: track });
    expect(screen.getByRole("button", { name: "Turn sound on" })).toBeInTheDocument();
  });
});

it("offers the way back to a face the student passed on", () => {
  // Discover is the only way to reach anyone, there is no search, and a pass
  // is final. Recognising someone here is the one chance to take one back.
  const handlers = card();
  fireEvent.click(screen.getByRole("button", { name: "See Ana in Discover" }));
  expect(handlers.onSeeAgain).toHaveBeenCalled();
});
