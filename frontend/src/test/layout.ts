import { act } from "@testing-library/react";
import { vi } from "vitest";

/**
 * jsdom lays nothing out. This gives every element `width` CSS px of content
 * box (as clientWidth, and to the ResizeObserver), and the page a root font size of `rootPx` (Android's text size
 * at 200% draws 16px text at 32px). Observers report on the next microtask,
 * as a browser reports after layout; `await afterLayout()` lets them.
 */
export function layOut(width: number, rootPx = 16): void {
  document.documentElement.style.fontSize = `${rootPx}px`;
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      private readonly report: ResizeObserverCallback;
      constructor(report: ResizeObserverCallback) {
        this.report = report;
      }
      observe(target: Element): void {
        queueMicrotask(() =>
          this.report([{ target, contentRect: { width } } as unknown as ResizeObserverEntry], this as unknown as ResizeObserver),
        );
      }
      unobserve(): void {
        return undefined;
      }
      disconnect(): void {
        return undefined;
      }
    },
  );
}

/** Lets the observers stubbed by `layOut` report. */
export async function afterLayout(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
  });
}
