import { beforeEach, describe, expect, it, vi } from "vitest";

/** What the fake hls.js did, and whether the player asked for it at all. */
const lib = vi.hoisted(() => ({
  imports: 0,
  supported: true,
  made: [] as { source: string; media: unknown; destroyed: boolean }[],
  /** hls.js arrives when this settles. */
  gate: Promise.resolve(),
}));

class FakeHls {
  static Events = { MANIFEST_PARSED: "manifest" };
  static isSupported = () => lib.supported;
  readonly record = { source: "", media: null as unknown, destroyed: false };
  constructor() {
    lib.made.push(this.record);
  }
  loadSource(source: string) {
    this.record.source = source;
  }
  attachMedia(media: unknown) {
    this.record.media = media;
  }
  on() {}
  destroy() {
    this.record.destroyed = true;
  }
}

function fakeAudio() {
  const audio = {
    src: "",
    currentTime: 0,
    play: vi.fn(async () => undefined),
    pause: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    removeAttribute: vi.fn(),
  };
  return audio as typeof audio & HTMLAudioElement;
}

/** The player module fresh each time, with hls.js not yet imported. */
async function player() {
  vi.resetModules();
  vi.doMock("hls.js", async () => {
    lib.imports += 1;
    await lib.gate;
    return { default: FakeHls };
  });
  const { HlsAudioController } = await import("./HlsAudio");
  const audio = fakeAudio();
  return { controller: new HlsAudioController(audio), audio };
}

/** Holds hls.js back until the test lets it arrive. */
function holdLibrary() {
  let open = () => {};
  lib.gate = new Promise<void>((resolve) => {
    open = resolve;
  });
  return open;
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  lib.imports = 0;
  lib.supported = true;
  lib.made.length = 0;
  lib.gate = Promise.resolve();
});

describe("the stream player's hls.js", () => {
  it("is not fetched for a plain song", async () => {
    const { controller, audio } = await player();
    controller.load("https://example.test/song.mp3", 0);
    await settle();
    expect(lib.imports).toBe(0);
    expect(audio.src).toBe("https://example.test/song.mp3");
  });

  it("is fetched for a stream, and plays it through hls.js", async () => {
    const { controller, audio } = await player();
    controller.load("https://example.test/live.m3u8", 0);
    await settle();
    expect(lib.imports).toBe(1);
    expect(lib.made).toHaveLength(1);
    expect(lib.made[0]).toMatchObject({ source: "https://example.test/live.m3u8", media: audio });
    expect(audio.src).toBe("");
  });

  it("makes play wait for it, so a tap in the meantime still starts the song", async () => {
    const open = holdLibrary();
    const { controller, audio } = await player();
    controller.load("https://example.test/live.m3u8", 0);
    const playing = controller.play();
    await settle();
    expect(audio.play).not.toHaveBeenCalled();
    open();
    await playing;
    expect(lib.made).toHaveLength(1);
    expect(audio.play).toHaveBeenCalledTimes(1);
  });

  it("ignores it when the track changed while it loaded", async () => {
    const open = holdLibrary();
    const { controller, audio } = await player();
    controller.load("https://example.test/first.m3u8", 0);
    controller.load("https://example.test/second.mp3", 0);
    open();
    await settle();
    expect(lib.made).toHaveLength(0);
    expect(audio.src).toBe("https://example.test/second.mp3");
  });

  it("attaches only the latest stream when two were asked for while it loaded", async () => {
    const open = holdLibrary();
    const { controller } = await player();
    controller.load("https://example.test/first.m3u8", 0);
    controller.load("https://example.test/second.m3u8", 0);
    controller.load("https://example.test/first.m3u8", 0);
    open();
    await settle();
    expect(lib.made).toHaveLength(1);
    expect(lib.made[0]?.source).toBe("https://example.test/first.m3u8");
  });

  it("is not attached once the player was destroyed", async () => {
    const open = holdLibrary();
    const { controller } = await player();
    controller.load("https://example.test/live.m3u8", 0);
    controller.destroy();
    open();
    await settle();
    expect(lib.made).toHaveLength(0);
  });

  it("lets the browser play the address itself where hls.js can't", async () => {
    lib.supported = false;
    const { controller, audio } = await player();
    controller.load("https://example.test/live.m3u8", 0);
    await settle();
    expect(lib.made).toHaveLength(0);
    expect(audio.src).toBe("https://example.test/live.m3u8");
  });

  it("destroys the previous stream when the next song loads", async () => {
    const { controller } = await player();
    controller.load("https://example.test/first.m3u8", 0);
    await settle();
    controller.load("https://example.test/second.mp3", 0);
    expect(lib.made[0]?.destroyed).toBe(true);
  });
});
