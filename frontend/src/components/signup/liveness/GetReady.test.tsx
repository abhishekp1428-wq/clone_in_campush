import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GuideState, Instruction } from "@/lib/faceGuide";
import { GetReady, START_ANYWAY_AFTER_MS } from "./GetReady";
import type { CameraStatus } from "./useCamera";
import type { GuideStatus } from "./useFaceGuide";

// The camera and the detector are the two things jsdom can't do; each is
// replaced at its hook, and everything GetReady decides runs for real.
const fake = vi.hoisted(() => ({
  camera: "live" as CameraStatus,
  guide: { kind: "loading" } as GuideStatus,
  retry: () => {},
}));

vi.mock("./useCamera", () => ({
  useCamera: () => ({
    status: fake.camera,
    stream: fake.camera === "live" ? ({ getTracks: () => [] } as unknown as MediaStream) : null,
    retry: fake.retry,
    release: () => {},
  }),
}));
vi.mock("./useFaceGuide", () => ({ useFaceGuide: () => fake.guide }));

function guiding(shown: Instruction, ready = false, hold = ready ? 1 : 0): GuideStatus {
  const state: GuideState = {
    shown,
    checks: { oneFace: shown !== "noFace" && shown !== "manyFaces", distance: ready, light: true },
    hold,
    ready,
  };
  return { kind: "guiding", state };
}

/** Each step of the 3·2·1 is its own timer, scheduled after the last one rendered. */
function countDown() {
  for (let step = 0; step < 4; step++) act(() => vi.advanceTimersByTime(700));
}

function renderReady() {
  const props = {
    onCountdownStart: vi.fn(),
    onCountdownCancel: vi.fn(),
    onCounted: vi.fn(),
  };
  const view = render(<GetReady {...props} />);
  const update = () => view.rerender(<GetReady {...props} />);
  return { ...props, update };
}

describe("GetReady", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    fake.camera = "live";
    fake.guide = { kind: "loading" };
    fake.retry = vi.fn();
  });
  afterEach(() => vi.useRealTimers());

  it("says what to do, one thing at a time", () => {
    fake.guide = guiding("tooFar");
    renderReady();
    expect(screen.getByText("Move a little closer")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Move a little closer");
  });

  it("counts down once the face is ready, and says so", () => {
    fake.guide = guiding("ready", true);
    const { onCountdownStart } = renderReady();
    expect(onCountdownStart).toHaveBeenCalledTimes(1);
    expect(screen.getByText("3")).toBeInTheDocument();
  });

  it("calls the countdown off when the face moves away, and starts again when it's back", () => {
    fake.guide = guiding("ready", true);
    const { onCountdownStart, onCountdownCancel, onCounted, update } = renderReady();
    fake.guide = guiding("offCentre");
    update();
    expect(onCountdownCancel).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(5000));
    expect(onCounted).not.toHaveBeenCalled();

    fake.guide = guiding("ready", true);
    update();
    expect(onCountdownStart).toHaveBeenCalledTimes(2);
  });

  it("hands over when the countdown ends", () => {
    fake.guide = guiding("ready", true);
    const { onCounted } = renderReady();
    countDown();
    expect(onCounted).toHaveBeenCalledTimes(1);
  });

  it("offers Start anyway at once when the guide can't load", () => {
    fake.guide = { kind: "unavailable" };
    const { onCountdownStart, onCountdownCancel, onCounted, update } = renderReady();
    expect(screen.getByText("Fit your face in the oval, then start.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Start anyway" }));
    expect(onCountdownStart).toHaveBeenCalledTimes(1);

    // Started by hand: the guide doesn't get to call it off.
    fake.guide = guiding("noFace");
    update();
    expect(onCountdownCancel).not.toHaveBeenCalled();
    countDown();
    expect(onCounted).toHaveBeenCalledTimes(1);
  });

  it("offers Start anyway only after a while when the guide is working", () => {
    fake.guide = guiding("noFace");
    renderReady();
    expect(screen.queryByRole("button", { name: "Start anyway" })).not.toBeInTheDocument();
    act(() => vi.advanceTimersByTime(START_ANYWAY_AFTER_MS));
    expect(screen.getByRole("button", { name: "Start anyway" })).toBeInTheDocument();
  });

  it("explains a refused camera", () => {
    fake.camera = "denied";
    renderReady();
    expect(screen.getByText("We need your camera for this check.")).toBeInTheDocument();
  });

  it.each([
    ["busy", "Your camera is busy."],
    ["missing", "We couldn't find a camera."],
  ] as const)("explains a %s camera and tries again", (status, words) => {
    fake.camera = status;
    renderReady();
    expect(screen.getByText(words)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(fake.retry).toHaveBeenCalled();
  });

  it("draws the hold ring-3 tall like the oval it goes round", () => {
    // It's turned a quarter so it fills from the top; turned without swapping
    // its radii it came out wide, a second ellipse cutting across the oval.
    const rect = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockReturnValue({ width: 390, height: 844, top: 0, left: 0, right: 390, bottom: 844, x: 0, y: 0, toJSON: () => ({}) });
    fake.guide = guiding("ready", false, 0.5);
    const { container } = render(
      <GetReady onCountdownStart={vi.fn()} onCountdownCancel={vi.fn()} onCounted={vi.fn()} />,
    );
    const ring = container.querySelector("ellipse[pathLength]");
    expect(ring).not.toBeNull();
    const rx = Number(ring?.getAttribute("rx"));
    const ry = Number(ring?.getAttribute("ry"));
    const quarterTurn = /rotate\(-?90/.test(ring?.getAttribute("transform") ?? "");
    const [width, height] = quarterTurn ? [ry, rx] : [rx, ry];
    expect(height).toBeGreaterThan(width);
    rect.mockRestore();
  });

  it("says the camera is starting while it asks", () => {
    fake.camera = "asking";
    renderReady();
    expect(screen.getByText("Allow the camera when your phone asks.")).toBeInTheDocument();
  });
});
