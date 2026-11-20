import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { Throw } from "@/types";
import { INK, MUTED, PAPER, RULE } from "../marks/papers";

/** Each throw in ink, on an 80-unit square. */
const DRAWINGS: Readonly<Record<Throw, ReactNode>> = {
  stone: (
    <>
      <path d="M14 46c0-12 10-20 22-21s28 6 29 18-8 20-24 20-27-5-27-17z" fill={INK} />
      <path d="M28 36c4-3 9-4 13-3" fill="none" stroke={MUTED} strokeWidth="2" strokeLinecap="round" />
    </>
  ),
  paper: (
    <>
      <path d="M20 14h28l12 12v40H20z" fill={PAPER} stroke={INK} strokeWidth="2.6" strokeLinejoin="round" />
      <path d="M48 14v12h12" fill="none" stroke={INK} strokeWidth="2.4" strokeLinejoin="round" />
      <path d="M27 36h26M27 44h24M27 52h26" stroke={RULE} strokeWidth="2" strokeLinecap="round" />
    </>
  ),
  scissors: (
    <>
      <g fill="none" stroke={INK} strokeWidth="3" strokeLinecap="round">
        <circle cx="27" cy="58" r="8" />
        <circle cx="53" cy="58" r="8" />
        <path d="M32 51.5L58 12M48 51.5L22 12" />
      </g>
      <circle cx="40" cy="38" r="2.6" fill={INK} />
    </>
  ),
};

interface ThrowDrawingProps {
  value: Throw;
  /** Names the drawing for screen readers; without one it's decoration. */
  title?: string;
  className?: string;
}

/**
 * Stone, paper or scissors, drawn in ink on paper. The svg is a piece of
 * paper (`.on-paper`), so its quiet strokes take their paper values wherever
 * it sits.
 */
export function ThrowDrawing({ value, title, className }: ThrowDrawingProps) {
  return (
    <svg viewBox="0 0 80 80" role="img" aria-hidden={title ? undefined : true} className={cn("on-paper", className)}>
      {title ? <title>{title}</title> : null}
      {DRAWINGS[value]}
    </svg>
  );
}
