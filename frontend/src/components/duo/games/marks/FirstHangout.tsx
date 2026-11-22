import { useId } from "react";
import { Desk, INK, LiftShadow, MarkFrame, PAPER, RULE, THEM, YOU, type MarkProps } from "./papers";

/** Build a first hangout: a torn chit, "chai" ticked in your pen, "a walk" in theirs. */
export function FirstHangout({ title, className }: MarkProps) {
  const lift = `${useId()}-lift`;
  return (
    <MarkFrame title={title} className={className}>
      <Desk />
      <LiftShadow id={lift} />
      <g transform="rotate(4 32 32)">
        <path
          d="M8 12l3-2 3 2 3-2 3 2 3-2 3 2 3-2 3 2 3-2 3 2 3-2 3 2 3-2 3 2 3-2 3 2V55H8z"
          fill={PAPER}
          filter={`url(#${lift})`}
        />
        <path d="M8 33H56" stroke={RULE} strokeWidth="1" />
        <g fill="none" stroke={INK} strokeWidth="1.5">
          <rect x="14" y="17" width="8" height="8" rx="1" />
          <rect x="14" y="39" width="8" height="8" rx="1" />
        </g>
        <text x="25.5" y="24.5" className="font-display" fontSize="10" fill={INK}>
          chai
        </text>
        <text x="25" y="46.5" className="font-display" fontSize="8.2" fill={INK}>
          a walk
        </text>
        <path d="M15 20.5l3 3.5 6-9" fill="none" stroke={YOU} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M15 42.5l3 3.5 6-9" fill="none" stroke={THEM} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </MarkFrame>
  );
}
