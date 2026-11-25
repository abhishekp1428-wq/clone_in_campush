import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/*
 * The pens and papers every game mark is drawn with (DESIGN.md: two pens, rani
 * for you and ink for them; marigold keeps; lilac is the desk).
 *
 * A mark is a piece of paper, so its <svg> carries `.on-paper`, which re-scopes
 * the tokens to their paper values wherever the mark sits: on the board, in a
 * sheet, in a cover. That is what makes MUTED, RULE, YOU_LETTERS and MARGIN the
 * same everywhere.
 */

/** The viewer's pen: whatever you circled, struck, ticked or pointed. */
export const YOU = "hsl(var(--primary))";
/** The other person's pen. */
export const THEM = "hsl(var(--ink))";
/** Anything printed: words on a card, a grid, a cassette. The same aubergine as their pen. */
export const INK = "hsl(var(--ink))";
/** Rani deep enough to read as letters on paper (`--primary-ink`, paper value). */
export const YOU_LETTERS = "hsl(var(--primary-ink))";
/** Quiet print: the "or" between two words, a column rule. */
export const MUTED = "hsl(var(--muted-foreground))";
/** The blush sheet itself. */
export const PAPER = "hsl(var(--paper))";
/** What two people share and keep. */
export const GOLD = "hsl(var(--gold))";
/** The lines printed on ruled paper (`--border`, paper value). */
export const RULE = "hsl(var(--border))";
/** The soft pink margin and header line of a notebook or an index card. */
export const MARGIN = "hsl(var(--primary-ink) / 0.35)";
/*
 * Lilac, the desk under paper. Its own token rather than `--plum`, because
 * `.on-paper` (on this svg, and on every sheet) re-scopes `--plum` to a muted
 * aubergine for words, which would turn the desk dark inside a sheet.
 */
export const DESK = "hsl(var(--desk))";

export interface MarkProps {
  /** Names the drawing for screen readers; without one it's decoration. */
  title?: string;
  className?: string;
}

/** The 64-unit square every mark is drawn in. */
export function MarkFrame({ title, className, children }: MarkProps & { children: ReactNode }) {
  return (
    <svg viewBox="0 0 64 64" role="img" aria-hidden={title ? undefined : true} className={cn("on-paper", className)}>
      {title ? <title>{title}</title> : null}
      {children}
    </svg>
  );
}

/** Plain blush paper, edge to edge. */
export function Paper() {
  return <rect width="64" height="64" fill={PAPER} />;
}

/** The lilac desk something lies on. */
export function Desk() {
  return <rect width="64" height="64" fill={DESK} />;
}

/** Notebook paper, a rule every 9 units. `id` must be this drawing's own (from `useId`). */
export function RuledPaper({ id }: { id: string }) {
  return (
    <>
      <defs>
        <pattern id={id} width="64" height="9" patternUnits="userSpaceOnUse">
          <rect width="64" height="9" fill={PAPER} />
          <path d="M0 8.5H64" stroke={RULE} strokeWidth="1" />
        </pattern>
      </defs>
      <rect width="64" height="64" fill={`url(#${id})`} />
    </>
  );
}

/** Graph paper, an 8-unit square grid. `id` must be this drawing's own (from `useId`). */
export function GraphPaper({ id, size = 64 }: { id: string; size?: number }) {
  return (
    <>
      <defs>
        <pattern id={id} width="8" height="8" patternUnits="userSpaceOnUse">
          <rect width="8" height="8" fill={PAPER} />
          <path d="M8 0V8M0 8H8" stroke={RULE} strokeOpacity="0.7" strokeWidth=".8" />
        </pattern>
      </defs>
      <rect width={size} height={size} fill={`url(#${id})`} />
    </>
  );
}

/**
 * The soft shadow of a loose sheet lying on the desk. Defines the filter only:
 * the sheet points at it with `filter={`url(#${id})`}`.
 */
export function LiftShadow({ id }: { id: string }) {
  return (
    <defs>
      <filter id={id} x="-12%" y="-12%" width="130%" height="130%">
        <feDropShadow dx="2" dy="4" stdDeviation="3.5" floodColor={INK} floodOpacity=".32" />
      </filter>
    </defs>
  );
}
