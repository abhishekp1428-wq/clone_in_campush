import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SketchStroke } from "@/types";
import { SketchPad } from "./SketchPad";

function rect(element: Element): void {
  element.getBoundingClientRect = () =>
    ({ left: 0, top: 0, width: 200, height: 200, right: 200, bottom: 200, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
  element.setPointerCapture = vi.fn();
}

function points(strokes: SketchStroke[] | undefined): number[][][] | undefined {
  return strokes?.map((stroke) => stroke.points);
}

function nativePointer(type: string, clientX: number, clientY: number, pointerId = 1): PointerEvent {
  const event = new Event(type, { bubbles: true, cancelable: true }) as PointerEvent;
  Object.defineProperties(event, {
    pointerId: { value: pointerId },
    pointerType: { value: "touch" },
    isPrimary: { value: true },
    button: { value: 0 },
    clientX: { value: clientX },
    clientY: { value: clientY },
  });
  return event;
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("SketchPad", () => {
  it("turns a drag into one stroke in board units with times", () => {
    let now = 0;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const onChange = vi.fn();
    const onStart = vi.fn();
    const { container } = render(<SketchPad onChange={onChange} onStart={onStart} disabled={false} />);
    const svg = container.querySelector("svg[data-sketch-pad]");
    expect(svg).not.toBeNull();
    if (!svg) throw new Error("Sketch pad SVG missing");
    rect(svg);

    fireEvent.pointerDown(svg, { pointerId: 1, pointerType: "touch", isPrimary: true, button: 0, clientX: 0, clientY: 0 });
    now = 500;
    fireEvent.pointerMove(svg, { pointerId: 1, pointerType: "touch", isPrimary: true, clientX: 100, clientY: 100 });
    expect(svg.querySelector("path[data-live-stroke]")).toHaveAttribute("d", "M0 0L500 500");
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.pointerUp(svg, { pointerId: 1, pointerType: "touch", isPrimary: true, clientX: 100, clientY: 100 });

    expect(svg.setPointerCapture).toHaveBeenCalledWith(1);
    expect(onStart).toHaveBeenCalledWith(0);
    expect(points(onChange.mock.calls.at(-1)?.[0])).toEqual([[[0, 0, 0], [500, 500, 500]]]);
    expect(svg.querySelector("path[data-live-stroke]")).toBeNull();
  });

  it("stops taking ink at the point limit and says so", () => {
    let now = 0;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const onChange = vi.fn();
    const { container } = render(<SketchPad onChange={onChange} onStart={vi.fn()} disabled={false} />);
    const svg = container.querySelector("svg[data-sketch-pad]");
    expect(svg).not.toBeNull();
    if (!svg) throw new Error("Sketch pad SVG missing");
    rect(svg);
    fireEvent.pointerDown(svg, { pointerId: 1, pointerType: "touch", isPrimary: true, button: 0, clientX: 0, clientY: 0 });
    let moved = 0;
    for (let row = 0; moved < 599; row += 1) {
      const xValues = row % 2 === 0 ? Array.from({ length: 200 }, (_, index) => index) : Array.from({ length: 200 }, (_, index) => 199 - index);
      for (const x of xValues) {
        if (moved >= 599) break;
        if (row === 0 && x === 0) continue;
        now += 4;
        fireEvent.pointerMove(svg, {
          pointerId: 1,
          pointerType: "touch",
          isPrimary: true,
          clientX: x,
          clientY: row,
        });
        moved += 1;
      }
    }
    fireEvent.pointerUp(svg, { pointerId: 1, pointerType: "touch", isPrimary: true, clientX: 198, clientY: 2 });

    expect(screen.getByText("That's all the ink.")).toBeInTheDocument();
    expect(points(onChange.mock.calls.at(-1)?.[0])?.[0]).toHaveLength(600);
    now += 4;
    fireEvent.pointerDown(svg, { pointerId: 2, pointerType: "touch", isPrimary: true, button: 0, clientX: 100, clientY: 100 });
    expect(onChange).toHaveBeenCalledOnce();
  });

  it("stops at sixty seconds after the first touch", () => {
    vi.useFakeTimers();
    let now = 0;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const onChange = vi.fn();
    const { container } = render(<SketchPad onChange={onChange} onStart={vi.fn()} disabled={false} />);
    const svg = container.querySelector("svg[data-sketch-pad]");
    expect(svg).not.toBeNull();
    if (!svg) throw new Error("Sketch pad SVG missing");
    rect(svg);
    fireEvent.pointerDown(svg, { pointerId: 1, pointerType: "touch", isPrimary: true, button: 0, clientX: 0, clientY: 0 });

    now = 60_000;
    act(() => vi.advanceTimersByTime(60_000));
    expect(screen.getByText("Time's up. Send it when you're ready.")).toBeInTheDocument();
    fireEvent.pointerMove(svg, { pointerId: 1, pointerType: "touch", isPrimary: true, clientX: 100, clientY: 100 });
    fireEvent.pointerUp(svg, { pointerId: 1, pointerType: "touch", isPrimary: true, clientX: 100, clientY: 100 });
    expect(onChange).toHaveBeenCalledOnce();
    expect(points(onChange.mock.calls.at(-1)?.[0])?.[0]).toHaveLength(1);
  });

  it("Clear empties the sheet and resets the clock", () => {
    let now = 0;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const onChange = vi.fn();
    const onStart = vi.fn();
    const { container } = render(<SketchPad onChange={onChange} onStart={onStart} disabled={false} />);
    const svg = container.querySelector("svg[data-sketch-pad]");
    expect(svg).not.toBeNull();
    if (!svg) throw new Error("Sketch pad SVG missing");
    rect(svg);
    fireEvent.pointerDown(svg, { pointerId: 1, pointerType: "touch", isPrimary: true, button: 0, clientX: 0, clientY: 0 });
    now = 50;
    fireEvent.pointerMove(svg, { pointerId: 1, pointerType: "touch", isPrimary: true, clientX: 40, clientY: 40 });
    fireEvent.pointerUp(svg, { pointerId: 1, pointerType: "touch", isPrimary: true, clientX: 40, clientY: 40 });
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));

    expect(onChange).toHaveBeenLastCalledWith([]);
    expect(onStart).toHaveBeenLastCalledWith(null);
    expect(container.querySelector('path[data-stroke="0"]')).toBeNull();
    expect(screen.queryByText("That's all the ink.")).toBeNull();
  });

  it("ignores a second pointer, samples four board units, clamps bounds, and commits on cancel", () => {
    const now = vi.spyOn(performance, "now").mockReturnValue(0);
    const onChange = vi.fn();
    const onStart = vi.fn();
    const { container } = render(<SketchPad onChange={onChange} onStart={onStart} disabled={false} />);
    const svg = container.querySelector("svg[data-sketch-pad]");
    expect(svg).not.toBeNull();
    if (!svg) throw new Error("Sketch pad SVG missing");
    rect(svg);
    svg.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1000, height: 1000, right: 1000, bottom: 1000, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;

    fireEvent.pointerDown(svg, { pointerId: 2, pointerType: "touch", isPrimary: false, button: 0, clientX: 10, clientY: 10 });
    expect(svg.setPointerCapture).not.toHaveBeenCalled();
    expect(onStart).not.toHaveBeenCalled();

    fireEvent.pointerDown(svg, { pointerId: 1, pointerType: "touch", isPrimary: true, button: 0, clientX: -20, clientY: 1020 });
    now.mockReturnValue(1);
    fireEvent(svg, nativePointer("pointermove", 1, 1000));
    now.mockReturnValue(2);
    fireEvent(svg, nativePointer("pointermove", 4, 1000));
    expect(svg.querySelector("path[data-live-stroke]")).toHaveAttribute("d", "M0 1000L4 1000");
    fireEvent(svg, nativePointer("pointercancel", 4, 1000));

    expect(onChange.mock.calls.at(-1)?.[0]).toEqual([{ points: [[0, 1000, 0], [4, 1000, 2]] }]);
    expect(svg.querySelector("path[data-live-stroke]")).toBeNull();
  });

  it("uses coalesced pointer points when the browser provides them", () => {
    let now = 0;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const onChange = vi.fn();
    const { container } = render(<SketchPad onChange={onChange} onStart={vi.fn()} disabled={false} />);
    const svg = container.querySelector("svg[data-sketch-pad]");
    expect(svg).not.toBeNull();
    if (!svg) throw new Error("Sketch pad SVG missing");
    rect(svg);
    fireEvent.pointerDown(svg, { pointerId: 1, pointerType: "touch", isPrimary: true, button: 0, clientX: 0, clientY: 0 });
    now = 1;
    const move = nativePointer("pointermove", 40, 40);
    Object.defineProperty(move, "getCoalescedEvents", {
      value: () => [nativePointer("pointermove", 20, 20), nativePointer("pointermove", 40, 40)],
    });
    fireEvent(svg, move);
    now = 2;
    fireEvent.pointerUp(svg, { pointerId: 1, pointerType: "touch", isPrimary: true, clientX: 40, clientY: 40 });

    expect(points(onChange.mock.calls.at(-1)?.[0])).toEqual([[[0, 0, 0], [100, 100, 1], [200, 200, 1]]]);
  });
});
