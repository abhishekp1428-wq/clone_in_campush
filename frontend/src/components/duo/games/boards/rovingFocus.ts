import { useCallback, useMemo, useRef, useState } from "react";

export type Step = (index: number, key: string) => number | null;
type FocusTarget = HTMLElement | SVGElement;

export function gridStep(columns: number, count: number): Step {
  return (index, key) => {
    let next: number;
    switch (key) {
      case "ArrowLeft":
        if (index % columns === 0) return null;
        next = index - 1;
        break;
      case "ArrowRight":
        if (index % columns === columns - 1) return null;
        next = index + 1;
        break;
      case "ArrowUp":
        next = index - columns;
        break;
      case "ArrowDown":
        next = index + columns;
        break;
      default:
        return null;
    }
    return next >= 0 && next < count ? next : null;
  };
}

export function useRovingFocus(
  count: number,
  step: Step,
  initial: number,
): {
  tabIndex(i: number): 0 | -1;
  onKeyDown(i: number): (event: KeyboardEvent) => void;
  ref(i: number): (el: HTMLElement | SVGElement | null) => void;
} {
  const initialIndex = count > 0 ? Math.min(Math.max(initial, 0), count - 1) : 0;
  const [focused, setFocused] = useState(initialIndex);
  const targets = useRef(new Map<number, FocusTarget>());
  const focusListeners = useRef(new Map<number, EventListener>());
  const refCallbacks = useRef(new Map<number, (el: HTMLElement | SVGElement | null) => void>());

  const tabIndex = useCallback((index: number): 0 | -1 => (index === focused ? 0 : -1), [focused]);
  const onKeyDown = useCallback(
    (index: number) => (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
      event.preventDefault();
      const next = step(index, event.key);
      if (next === null || next < 0 || next >= count) return;
      setFocused(next);
      targets.current.get(next)?.focus();
    },
    [count, step],
  );
  const ref = useCallback((index: number) => {
    const existing = refCallbacks.current.get(index);
    if (existing) return existing;
    const callback = (element: HTMLElement | SVGElement | null) => {
      const old = targets.current.get(index);
      const listener = focusListeners.current.get(index);
      if (old && listener) old.removeEventListener("focus", listener);
      if (!element) {
        targets.current.delete(index);
        focusListeners.current.delete(index);
        return;
      }
      const onFocus = () => setFocused(index);
      targets.current.set(index, element);
      focusListeners.current.set(index, onFocus);
      element.addEventListener("focus", onFocus);
    };
    refCallbacks.current.set(index, callback);
    return callback;
  }, []);

  return useMemo(() => ({ tabIndex, onKeyDown, ref }), [tabIndex, onKeyDown, ref]);
}
