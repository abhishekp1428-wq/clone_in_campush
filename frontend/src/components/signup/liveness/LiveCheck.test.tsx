import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FaceSample, Move } from "@/lib/faceChallenge";
import type { GuideState, Instruction } from "@/lib/faceGuide";
import type { LivenessSession } from "@/services/liveness/LivenessService";
import { LiveCheck } from "./LiveCheck";
import type { CameraStatus } from "./useCamera";
import type { TrackedFrame, TrackingStatus } from "./useFaceTracking";

// The camera and the face model are the two things jsdom can't do; each is
// replaced at its hook, and everything LiveCheck decides runs for real. The
// model's frames are handed in through the hook's own callback.
const fake = vi.hoisted(() => ({
  camera: "live" as CameraStatus,
  tracking: { kind: "loading" } as TrackingStatus,
  retry: () => {},
  release: () => {},
  onFrame: undefined as ((frame: TrackedFrame, now: number) => void) | undefined,
}));

vi.mock("./useCamera", () => ({
  useCamera: () => ({
    status: fake.camera,
    stream: fake.camera === "live" ? ({ getTracks: () => [] } as unknown as MediaStream) : null,
    retry: fake.retry,
    release: fake.release,
  }),
}));
vi.mock("./useFaceTracking", () => ({
  useFaceTracking: (
    _video: unknown,
    _display: unknown,
    _enabled: boolean,
    onFrame: (frame: TrackedFrame, now: number) => void,
  ) => {
    fake.onFrame = onFrame;
    return fake.tracking;
  },
}));

function guiding(shown: Instruction, ready = false, hold = ready ? 1 : 0): TrackingStatus {
  const state: GuideState = {
    shown,
    checks: { oneFace: shown !== "noFace" && shown !== "manyFaces", distance: ready, light: true },
    hold,
    ready,
  };
  return { kind: "guiding", state };
}

const SESSION: LivenessSession = {
  id: "s1",
  provider: "face_challenge",
  moves: 3,
  expiresAt: Date.now() + 180_000,
};

const STRAIGHT: FaceSample = { faces: 1, yaw: 0, pitch: 0, blink: 0.05, smile: 0.05, jaw: 0.05, size: 0.35 };

let clock = 0;
let shot = 0;
/** One frame from the model, 80 ms after the last. */
function frame(sample: FaceSample) {
  clock += 80;
  act(() => fake.onFrame?.({ sample, photo: () => `photo-${++shot}` }, clock));
}
function frames(sample: FaceSample, count: number) {
  for (let i = 0; i < count; i++) frame(sample);
}

/** Lets the server's answers (resolved promises) reach the check. */
async function answered() {
  await act(async () => {});
}

/** The server: the moves it reveals, in order, then null (decided). */
function server(...moves: Move[]) {
  const next = [...moves];
  return vi.fn(async (_step: number, _photo: string) => next.shift() ?? null);
}

function renderCheck(session: LivenessSession | null = null, onSkip?: () => void, onPhoto = server()) {
  const props = { onReady: vi.fn(), onPhoto, onFinished: vi.fn(), onFailed: vi.fn() };
  const view = render(<LiveCheck session={session} {...props} onSkip={onSkip} />);
  const update = (next: LivenessSession | null = session) =>
    view.rerender(<LiveCheck session={next} {...props} onSkip={onSkip} />);
  return { ...props, update, container: view.container };
}

const status = () => screen.getByRole("status").textContent;

describe("LiveCheck", () => {
  beforeEach(() => {
    fake.camera = "live";
    fake.tracking = { kind: "loading" };
    fake.retry = vi.fn();
    fake.release = vi.fn();
    fake.onFrame = undefined;
    clock = 0;
    shot = 0;
    vi.spyOn(performance, "now").mockImplementation(() => clock);
  });
  afterEach(() => vi.restoreAllMocks());

  it("guides into place one thing at a time, then asks for a check once", () => {
    const view = renderCheck();
    expect(status()).toBe("Getting the check ready…");
    fake.tracking = guiding("tooFar");
    view.update();
    expect(status()).toBe("Move a little closer");
    expect(view.onReady).not.toHaveBeenCalled();
    fake.tracking = guiding("ready", true);
    view.update();
    view.update();
    expect(view.onReady).toHaveBeenCalledTimes(1);
    expect(status()).toBe("Hold still…");
  });

  it("sends each photo as it's taken and shows each move the server reveals", async () => {
    fake.tracking = guiding("ready", true);
    const view = renderCheck(SESSION, undefined, server("turn_left", "look_up", "open_mouth"));
    expect(screen.getByText("Three quick moves")).toBeInTheDocument();
    frames(STRAIGHT, 2);
    expect(status()).toBe("Hold still…");
    await answered();
    frame(STRAIGHT);
    expect(status()).toBe("Turn your head to your left");
    expect(screen.getByText("Move 1 of 3")).toBeInTheDocument();
    frames({ ...STRAIGHT, yaw: 0.25 }, 2);
    expect(status()).toBe("Now back to the middle");
    await answered();
    frames(STRAIGHT, 8);
    expect(status()).toBe("Tilt your head up");
    frames({ ...STRAIGHT, pitch: 0.3 }, 2);
    await answered();
    frames(STRAIGHT, 8);
    expect(status()).toBe("Open your mouth wide");
    expect(screen.getByText("Move 3 of 3")).toBeInTheDocument();
    frames({ ...STRAIGHT, jaw: 0.8 }, 2);

    expect(view.onPhoto.mock.calls).toEqual([
      [0, "photo-1"],
      [1, "photo-2"],
      [2, "photo-3"],
      [3, "photo-4"],
    ]);
    expect(view.onFinished).toHaveBeenCalledTimes(1);
    expect(fake.release).toHaveBeenCalled();
    expect(view.onFailed).not.toHaveBeenCalled();
  });

  it("waits for the server's next move, holding still", async () => {
    fake.tracking = guiding("ready", true);
    let reveal: (move: Move | null) => void = () => {};
    const slow = vi.fn(() => new Promise<Move | null>((resolve) => (reveal = resolve)));
    renderCheck(SESSION, undefined, slow);
    frames(STRAIGHT, 2);
    frames({ ...STRAIGHT, yaw: 0.25 }, 3);
    expect(status()).toBe("Hold still…");
    reveal("look_down");
    await answered();
    frame(STRAIGHT);
    expect(status()).toBe("Tilt your head down");
  });

  it("asks for a relaxed face before the straight photo", () => {
    fake.tracking = guiding("ready", true);
    renderCheck(SESSION);
    frame({ ...STRAIGHT, smile: 0.8 });
    expect(status()).toBe("Relax your face for a moment");
  });

  it("says when the face has gone, and gives up after a while", () => {
    fake.tracking = guiding("ready", true);
    const view = renderCheck(SESSION);
    frames(STRAIGHT, 2);
    fake.tracking = guiding("noFace");
    view.update();
    frame({ ...STRAIGHT, faces: 0 });
    expect(status()).toBe("Position your face inside the frame");
    frames({ ...STRAIGHT, faces: 0 }, 40);
    expect(view.onFailed).toHaveBeenCalledWith("lost");
    expect(fake.release).toHaveBeenCalled();
    expect(view.onFinished).not.toHaveBeenCalled();
  });

  it("shows a turn's arrow on the side the student turns to, as they see themselves", async () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
      width: 390,
      height: 844,
      top: 0,
      left: 0,
      right: 390,
      bottom: 844,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    fake.tracking = guiding("ready", true);
    const { container } = renderCheck(SESSION, undefined, server("turn_left"));
    frames(STRAIGHT, 2);
    await answered();
    frame(STRAIGHT);
    const arrow = container.querySelector<HTMLElement>("div[aria-hidden].rounded-full.bg-paper");
    expect(arrow).not.toBeNull();
    expect(arrow?.style.left).not.toBe("");
    expect(arrow?.style.right).toBe("");
  });

  it("can't run without the face model, and says so", () => {
    fake.tracking = { kind: "unavailable" };
    renderCheck();
    expect(screen.getByText("The check couldn't start.")).toBeInTheDocument();
  });

  it("offers local development's skip only when given one", () => {
    const onSkip = vi.fn();
    fake.tracking = guiding("noFace");
    const { update } = renderCheck(null, onSkip);
    fireEvent.click(screen.getByRole("button", { name: "Finish without the camera (local only)" }));
    expect(onSkip).toHaveBeenCalled();
    update();
    fake.tracking = guiding("noFace");
    render(
      <LiveCheck session={null} onReady={vi.fn()} onPhoto={server()} onFinished={vi.fn()} onFailed={vi.fn()} />,
    );
    expect(screen.getAllByRole("button", { name: /local only/ })).toHaveLength(1);
  });

  it("explains a refused camera", () => {
    fake.camera = "denied";
    renderCheck();
    expect(screen.getByText("We need your camera for this check.")).toBeInTheDocument();
  });

  it.each([
    ["busy", "Your camera is busy."],
    ["missing", "We couldn't find a camera."],
  ] as const)("explains a %s camera and tries again", (camera, words) => {
    fake.camera = camera;
    renderCheck();
    expect(screen.getByText(words)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(fake.retry).toHaveBeenCalled();
  });

  it("draws the ring tall like the oval it goes round", () => {
    // It's turned a quarter so it fills from the top; turned without swapping
    // its radii it came out wide, a second ellipse cutting across the oval.
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
      width: 390,
      height: 844,
      top: 0,
      left: 0,
      right: 390,
      bottom: 844,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    fake.tracking = guiding("ready", false, 0.5);
    const { container } = renderCheck();
    const ring = container.querySelector("ellipse[pathLength]");
    expect(ring).not.toBeNull();
    const rx = Number(ring?.getAttribute("rx"));
    const ry = Number(ring?.getAttribute("ry"));
    const quarterTurn = /rotate\(-?90/.test(ring?.getAttribute("transform") ?? "");
    const [width, height] = quarterTurn ? [ry, rx] : [rx, ry];
    expect(height).toBeGreaterThan(width);
  });

  it("says the camera is starting while it asks", () => {
    fake.camera = "asking";
    renderCheck();
    expect(screen.getByText("Allow the camera when your phone asks.")).toBeInTheDocument();
  });
});
