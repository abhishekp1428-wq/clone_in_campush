import { cubicBezierAsString, useReducedMotion } from "framer-motion";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useStableCallback } from "@/hooks/useStableCallback";
import { FLIP_EASE, FLIP_MS } from "@/lib/motion";
import { cn } from "@/lib/utils";

interface PageFlipProps {
  /** A new key turns the page once. The first one only opens the book. */
  flipKey: string | number;
  /** The page has turned: show what's on the next one. Not called if a newer key restarted the turn. */
  onTurned?: () => void;
  /**
   * The page itself: its paper, size and corners. It's what's seen under the
   * page while it turns, so give it the paper's background. No padding or
   * `overflow-hidden`: the turning page is its full size and lifts out of it.
   */
  className?: string;
  /** What's written on the page. */
  children: ReactNode;
}

/*
 * The page turns on its left edge, the spine, with the perspective drawn from
 * there. It stops 2° short of flat so it never lies in the left page's plane.
 * Past the vertical its back faces you: plain paper, the writing being on the
 * front, so the second half of the turn is the same page coming down over
 * the left one, not a blank wait.
 */
const TURN: Keyframe[] = [
  { transform: "perspective(900px) rotateY(0deg)" },
  { transform: "perspective(900px) rotateY(-178deg)" },
];
const EASING = cubicBezierAsString(FLIP_EASE);

/**
 * Flip: the right page of a book turning on its spine, as when Book Cricket
 * opens the book. The page carries its writing away with it and shows blank
 * paper beneath; past vertical its plain back comes down over the left page.
 * `onTurned` is the moment to write the next page, which then appears with
 * the page lying flat again, in the same frame. With reduced motion,
 * `onTurned` is called straight away.
 */
export function PageFlip({ flipKey, onTurned, className, children }: PageFlipProps) {
  const reduce = useReducedMotion();
  const leaf = useRef<HTMLDivElement>(null);
  const lastKey = useRef(flipKey);
  const turning = useRef<Animation | null>(null);
  // A turn that has ended but still holds the page over, until the next page is written.
  const turned = useRef<Animation | null>(null);
  const [landings, setLandings] = useState(0);
  const turnedCallback = useStableCallback(() => onTurned?.());

  useLayoutEffect(() => {
    if (Object.is(lastKey.current, flipKey)) return;
    lastKey.current = flipKey;
    // A key while a page is turning starts the turn again; the old turn never calls back.
    turning.current?.cancel();
    turning.current = null;
    turned.current?.cancel();
    turned.current = null;

    const page = leaf.current;
    if (reduce || !page || typeof page.animate !== "function") {
      turnedCallback();
      return;
    }
    const turn = page.animate(TURN, { duration: FLIP_MS, easing: EASING, fill: "forwards" });
    turning.current = turn;
    turn.onfinish = () => {
      if (turning.current !== turn) return;
      turning.current = null;
      turned.current = turn;
      // Batched with whatever onTurned writes: the page comes back flat in
      // the same commit as the next page's writing, never with the old one.
      setLandings((n) => n + 1);
      turnedCallback();
    };
  }, [flipKey, reduce, turnedCallback]);

  useLayoutEffect(() => {
    turned.current?.cancel();
    turned.current = null;
  }, [landings]);

  // Put away mid-turn, it stops and never calls back.
  useEffect(
    () => () => {
      turning.current?.cancel();
      turning.current = null;
    },
    [],
  );

  return (
    <div className={cn("relative", className)}>
      {/* The leaf: its own paper is both its faces, so its back shows once it's past vertical. */}
      <div ref={leaf} className="relative h-full origin-left rounded-[inherit] [background:inherit] [transform-style:preserve-3d]">
        {/* The front, with the writing, a hair above the paper: hidden while the back faces you. */}
        <div data-front className="absolute inset-0 rounded-[inherit] [background:inherit] backface-hidden [transform:translateZ(0.1px)]">
          {children}
        </div>
      </div>
    </div>
  );
}
