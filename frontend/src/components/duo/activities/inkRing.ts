import { useLayoutEffect, useRef, useState } from "react";

/** The size a hand-drawn ring was drawn at, before it's fitted to what it circles. */
export interface RingBoard {
  width: number;
  height: number;
}

/** A ring drawn on `board`, scaled to an element's own size so the pen never stretches. */
export function scaledRing(path: string, width: number, height: number, board: RingBoard): string {
  let axis = 0;
  return path.replace(/-?\d+(\.\d+)?/g, (num) => {
    const scaled = axis % 2 === 0 ? (Number(num) * width) / board.width : (Number(num) * height) / board.height;
    axis += 1;
    return scaled.toFixed(1);
  });
}

/** An element's size, kept current. Before it is measured (or with no observer) a phone-ish default. */
export function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ width: 300, height: 80 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const { offsetWidth: width, offsetHeight: height } = el;
      if (width > 0 && height > 0) {
        setSize((old) => (old.width === width && old.height === height ? old : { width, height }));
      }
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, size] as const;
}
