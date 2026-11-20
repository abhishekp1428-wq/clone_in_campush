import { useId } from "react";
import { Desk, GOLD, INK, LiftShadow, MarkFrame, THEM, YOU, type MarkProps } from "./papers";

/** What should we watch?: an admit-two ticket torn in two, a pick written on each half, one in each pen. */
export function MoviePick({ title, className }: MarkProps) {
  const lift = `${useId()}-lift`;
  return (
    <MarkFrame title={title} className={className}>
      <Desk />
      <LiftShadow id={lift} />
      <g transform="translate(-1 -6) rotate(-10 18 32)">
        <path
          d="M5 19H31.5l-1.5 3.25 1.5 3.25-1.5 3.25 1.5 3.25-1.5 3.25 1.5 3.25-1.5 3.25 1.5 3.25H5v-8.5a4.5 4.5 0 0 0 0-9z"
          fill={GOLD}
          filter={`url(#${lift})`}
        />
        <text x="11" y="28.5" className="font-shout" fontSize="8" fill={INK}>
          ADMIT
        </text>
        <path d="M11.5 37.5c2.5-1.6 4 1.6 6.5 0s4-1.6 6.5 0" fill="none" stroke={YOU} strokeWidth="2.2" strokeLinecap="round" />
      </g>
      <g transform="translate(1 7) rotate(6 46 32)">
        <path
          d="M31.5 19H58v8.5a4.5 4.5 0 0 0 0 9V45H31.5l-1.5-3.25 1.5-3.25-1.5-3.25 1.5-3.25-1.5-3.25 1.5-3.25-1.5-3.25 1.5-3.25z"
          fill={GOLD}
          filter={`url(#${lift})`}
        />
        <text x="37" y="28.5" className="font-shout" fontSize="8" fill={INK}>
          TWO
        </text>
        <path d="M37 37.5c2.5-1.6 4 1.6 6.5 0s4-1.6 6.5 0" fill="none" stroke={THEM} strokeWidth="2" strokeLinecap="round" />
      </g>
    </MarkFrame>
  );
}
