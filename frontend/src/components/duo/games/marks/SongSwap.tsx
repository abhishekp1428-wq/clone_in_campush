import { useId } from "react";
import { Desk, GOLD, INK, LiftShadow, MarkFrame, MUTED, PAPER, THEM, YOU, type MarkProps } from "./papers";

/** Pick a song for each other: a mixtape on the desk, one track written in each pen. */
export function SongSwap({ title, className }: MarkProps) {
  const lift = `${useId()}-lift`;
  return (
    <MarkFrame title={title} className={className}>
      <Desk />
      <LiftShadow id={lift} />
      <g transform="rotate(-5 32 32)">
        <rect x="6" y="13" width="52" height="38" rx="3.5" fill={INK} filter={`url(#${lift})`} />
        <rect x="10" y="16.5" width="44" height="24" rx="2" fill={PAPER} />
        <rect x="10" y="16.5" width="44" height="2.5" fill={GOLD} />
        <path d="M14 23.5c2.5-1.5 4 1.5 6.5 0s4-1.5 6.5 0 4 1.5 6.5 0 4-1.5 6.5 0" fill="none" stroke={YOU} strokeWidth="1.7" strokeLinecap="round" />
        <path d="M14 28.5c2.5-1.5 4 1.5 6.5 0s4-1.5 6.5 0 4 1.5 6.5 0" fill="none" stroke={THEM} strokeWidth="1.6" strokeLinecap="round" />
        {/* The window: more tape wound on one reel than the other, so it's playing. */}
        <rect x="18" y="31" width="28" height="8.5" rx="2" fill={MUTED} />
        <circle cx="25" cy="35.25" r="3.9" fill={INK} />
        <circle cx="39" cy="35.25" r="2.5" fill={INK} />
        <g fill="none" stroke={PAPER} strokeWidth="1.2">
          <circle cx="25" cy="35.25" r="1.5" />
          <circle cx="39" cy="35.25" r="1.5" />
        </g>
        <path d="M18 51l2.5-6h23l2.5 6" fill="none" stroke={MUTED} strokeWidth="1.3" strokeLinejoin="round" />
        <g fill={MUTED}>
          <circle cx="25" cy="48" r="1.2" />
          <circle cx="39" cy="48" r="1.2" />
        </g>
      </g>
    </MarkFrame>
  );
}
