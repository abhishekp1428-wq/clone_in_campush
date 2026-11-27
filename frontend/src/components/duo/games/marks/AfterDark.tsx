import { useId } from "react";
import {
  Desk,
  GOLD,
  INK,
  LiftShadow,
  MarkFrame,
  PAPER,
  Paper,
  RULE,
  THEM,
  YOU,
  YOU_LETTERS,
  type MarkProps,
} from "./papers";

/*
 * The After dark games' marks, as approved in the Wave 4 mock. The two packs keep
 * their public pack's drawing with a small crescent in the corner; the three new
 * games get their own. Same pens and papers as every mark: nothing dark or neon.
 */

/** The small crescent that says "the After Dark pack". */
function Crescent() {
  return <path d="M55 5a9 9 0 1 0 5 15 7 7 0 0 1-5-15z" fill={INK} />;
}

/** Who's More Likely: After Dark: the two of you, your pen pointing, a crescent. */
export function WhoMoreLikelyAfterDark({ title, className }: MarkProps) {
  return (
    <MarkFrame title={title} className={className}>
      <Paper />
      <g fill="none" stroke={THEM} strokeWidth="1.9" strokeLinecap="round">
        <circle cx="18" cy="42" r="6.5" />
        <path d="M7 62c2-8 20-8 22 0" />
        <circle cx="46" cy="42" r="6.5" />
        <path d="M35 62c2-8 20-8 22 0" />
      </g>
      <g fill="none" stroke={YOU} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
        <path d="M6 9C19 10 34 17 41 30" />
        <path d="M35.6 28.6l5.5 1.9 1.3-5.7" />
      </g>
      <Crescent />
    </MarkFrame>
  );
}

/** Never Have I Ever: After Dark: a ticked list on the desk, a crescent. */
export function NeverHaveIEverAfterDark({ title, className }: MarkProps) {
  const lift = `${useId()}-lift`;
  return (
    <MarkFrame title={title} className={className}>
      <Desk />
      <LiftShadow id={lift} />
      <g transform="rotate(-8 32 34)">
        <rect x="12" y="20" width="40" height="34" rx="2" fill={PAPER} filter={`url(#${lift})`} />
        <path d="M18 31h28M18 39h22M18 47h25" fill="none" stroke={THEM} strokeWidth="1.9" strokeLinecap="round" />
      </g>
      <path d="M17 33l4 4 8-9" fill="none" stroke={YOU} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
      <Crescent />
    </MarkFrame>
  );
}

/** Truth or Dare: two folded chits, T and D. */
export function TruthOrDare({ title, className }: MarkProps) {
  const lift = `${useId()}-lift`;
  return (
    <MarkFrame title={title} className={className}>
      <Desk />
      <LiftShadow id={lift} />
      <g transform="rotate(-10 20 34)">
        <rect x="6" y="18" width="26" height="30" rx="2" fill={PAPER} filter={`url(#${lift})`} />
        <path d="M6 33h26" stroke={RULE} strokeWidth="1.5" />
        <text x="19" y="44" textAnchor="middle" className="font-display" fontSize="13" fill={YOU_LETTERS}>
          T
        </text>
      </g>
      <g transform="rotate(9 44 34)">
        <rect x="32" y="16" width="26" height="30" rx="2" fill={GOLD} filter={`url(#${lift})`} />
        <path d="M32 31h26" stroke={THEM} strokeOpacity="0.3" strokeWidth="1.5" />
        <text x="45" y="42" textAnchor="middle" className="font-display" fontSize="13" fill={THEM}>
          D
        </text>
      </g>
      <path d="M10 56c6 2 12 2 18 0" fill="none" stroke={YOU} strokeWidth="2" strokeLinecap="round" />
    </MarkFrame>
  );
}

/** Egg Race: a maze corner, your path through it, and the egg. */
export function EggRace({ title, className }: MarkProps) {
  return (
    <MarkFrame title={title} className={className}>
      <Desk />
      <g fill="none" stroke={THEM} strokeWidth="2.4" strokeLinecap="square">
        <path d="M6 6h52v52H6zM6 20h16M34 6v14h12M20 34h24v24M34 34V46M6 46h14" />
      </g>
      <path
        d="M10 13h18v14h16"
        fill="none"
        stroke={YOU}
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray="3 3"
      />
      <ellipse cx="51" cy="48" rx="5" ry="6.4" fill={PAPER} stroke={THEM} strokeWidth="1.8" />
    </MarkFrame>
  );
}

/** Swim Team: one swimmer between two lane ropes, your arm steering. */
export function SwimTeam({ title, className }: MarkProps) {
  return (
    <MarkFrame title={title} className={className}>
      <rect width="64" height="64" fill="hsl(var(--mor) / 0.3)" />
      <g stroke={THEM} strokeWidth="2" strokeLinecap="round" strokeDasharray="2 5">
        <path d="M14 0v64M50 0v64" />
      </g>
      <path d="M22 40c4-3 8-3 12 0s8 3 12 0" fill="none" stroke={THEM} strokeWidth="1.9" strokeLinecap="round" />
      <circle cx="32" cy="24" r="5" fill={PAPER} stroke={THEM} strokeWidth="1.9" />
      <path d="M20 30l-4-9M44 30l4-9" stroke={YOU} strokeWidth="2.3" strokeLinecap="round" />
    </MarkFrame>
  );
}
