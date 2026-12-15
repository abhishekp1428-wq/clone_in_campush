import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CampusPost, CampusSong } from "@/services";
import { PostCard } from "./PostCard";

const mocks = vi.hoisted(() => ({ playback: vi.fn() }));
vi.mock("@/services", () => ({ campusService: { playback: mocks.playback } }));
vi.mock("./PostMedia", () => ({ PostMedia: () => <div /> }));

class FakeAudio {
  static instances: FakeAudio[] = [];
  currentTime = 0;
  muted = false;
  loop = false;
  paused = true;
  readonly src: string;
  readonly listeners = new Map<string, Array<() => void>>();
  play = vi.fn(async () => { this.paused = false; });
  pause = vi.fn(() => { this.paused = true; });

  constructor(src: string) {
    this.src = src;
    FakeAudio.instances.push(this);
  }

  addEventListener(type: string, listener: () => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }

  emit(type: string) {
    for (const listener of this.listeners.get(type) ?? []) listener();
  }
}

class FakeIntersectionObserver {
  static instances: FakeIntersectionObserver[] = [];
  readonly targets = new Set<Element>();
  private readonly callback: IntersectionObserverCallback;

  constructor(callback: IntersectionObserverCallback) {
    this.callback = callback;
    FakeIntersectionObserver.instances.push(this);
  }

  observe(target: Element) { this.targets.add(target); }
  disconnect() { this.targets.clear(); }
  unobserve(target: Element) { this.targets.delete(target); }

  static report(target: Element, ratio: number) {
    for (const observer of FakeIntersectionObserver.instances) {
      if (!observer.targets.has(target)) continue;
      observer.callback(
        [{ target, intersectionRatio: ratio, isIntersecting: ratio > 0 } as IntersectionObserverEntry],
        observer as unknown as IntersectionObserver,
      );
    }
  }
}

const song: CampusSong = {
  source: "itunes",
  id: "123",
  title: "First Song",
  artist: "First Artist",
  artworkUrl: null,
  link: "https://music.apple.com/song/123",
};

function makePost(id: string): CampusPost {
  return {
    id,
    author: { publicId: `author-${id}`, name: "Ana Rao", photoUrl: null },
    photo: { id: `photo-${id}`, url: "/p.jpg", thumbnailUrl: "/t.jpg", width: 1600, height: 900 },
    caption: "golden hour",
    createdAt: 0,
    expiresAt: 3_600_000,
    mine: false,
    music: null,
    song,
    likedByMe: false,
    likeCount: null,
  };
}

function renderCard(id: string) {
  const handlers = {
    onLike: vi.fn(),
    onPlay: vi.fn(),
    onSeeAgain: vi.fn(),
    onMore: vi.fn(),
    onView: vi.fn(),
  };
  const view = render(<PostCard post={makePost(id)} now={1000} {...handlers} />);
  const card = view.container.querySelector("article");
  if (!card) throw new Error("Post card was not rendered");
  return { ...view, card };
}

function makeVisible(card: Element, ratio: number) {
  act(() => FakeIntersectionObserver.report(card, ratio));
}

describe("Campus feed music autoplay", () => {
  beforeEach(() => {
    mocks.playback.mockReset().mockResolvedValue({ previewUrl: "https://audio.example.test/preview.m4a" });
    FakeAudio.instances = [];
    FakeIntersectionObserver.instances = [];
    window.localStorage.clear();
    vi.stubGlobal("Audio", FakeAudio as unknown as typeof Audio);
    vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver as unknown as typeof IntersectionObserver);
  });

  it("does not fetch playback for a post that never becomes visible", async () => {
    renderCard("never-visible");
    await act(async () => Promise.resolve());
    expect(mocks.playback).not.toHaveBeenCalled();
    expect(FakeAudio.instances).toHaveLength(0);
  });

  it("waits for a user gesture, then autoplays the visible post", async () => {
    const { card } = renderCard("gesture");
    makeVisible(card, 0.7);
    await waitFor(() => expect(mocks.playback).toHaveBeenCalledWith("gesture"));
    expect(FakeAudio.instances[0]?.play).not.toHaveBeenCalled();
    const soundHint = await screen.findByRole("button", { name: "Tap for sound" });

    fireEvent.pointerDown(soundHint);
    expect(FakeAudio.instances[0]?.play).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole("button", { name: "Tap for sound" })).not.toBeInTheDocument());
  });

  it("pauses and resets when scrolled below the visibility threshold", async () => {
    const { card } = renderCard("scroll-away");
    makeVisible(card, 0.8);
    await waitFor(() => expect(FakeAudio.instances[0]?.play).toHaveBeenCalled());
    const audio = FakeAudio.instances[0]!;
    audio.currentTime = 12;
    makeVisible(card, 0.2);
    expect(audio.pause).toHaveBeenCalled();
    expect(audio.currentTime).toBe(0);
  });

  it("plays only the most visible post at a time", async () => {
    const first = renderCard("first");
    const second = renderCard("second");
    makeVisible(first.card, 0.72);
    await waitFor(() => expect(FakeAudio.instances).toHaveLength(1));
    await waitFor(() => expect(FakeAudio.instances[0]?.play).toHaveBeenCalled());
    makeVisible(second.card, 0.88);
    await waitFor(() => expect(FakeAudio.instances.at(-1)?.play).toHaveBeenCalled());
    expect(FakeAudio.instances[0]?.pause).toHaveBeenCalled();
    expect(FakeAudio.instances.at(-1)?.muted).toBe(false);
  });

  it("persists feed-wide mute and applies it to later posts", async () => {
    const first = renderCard("mute-one");
    makeVisible(first.card, 0.9);
    await waitFor(() => expect(FakeAudio.instances[0]?.play).toHaveBeenCalled());
    const muteButton = screen.getByRole("button", { name: "Mute music" });
    fireEvent.click(muteButton);
    expect(screen.getByRole("button", { name: "Unmute music" })).toHaveAttribute("aria-pressed", "true");
    expect(window.localStorage.getItem("campus_crush_campus_music_muted_v1")).toBe("true");
    expect(FakeAudio.instances[0]?.muted).toBe(true);

    const second = renderCard("mute-two");
    makeVisible(second.card, 0.95);
    await waitFor(() => expect(FakeAudio.instances.at(-1)?.play).toHaveBeenCalled());
    expect(FakeAudio.instances.at(-1)?.muted).toBe(true);
    expect(screen.getAllByRole("button", { name: "Unmute music" })).toHaveLength(2);
  });

  it("restarts the preview when it reaches 30 seconds or ends", async () => {
    const { card } = renderCard("loops");
    makeVisible(card, 0.9);
    await waitFor(() => expect(FakeAudio.instances[0]?.play).toHaveBeenCalled());
    const audio = FakeAudio.instances[0]!;
    expect(audio.loop).toBe(true);
    audio.currentTime = 30;
    act(() => audio.emit("timeupdate"));
    expect(audio.currentTime).toBe(0);
    audio.currentTime = 15;
    act(() => audio.emit("ended"));
    await waitFor(() => expect(audio.play).toHaveBeenCalledTimes(2));
    expect(audio.currentTime).toBe(0);
  });
});
