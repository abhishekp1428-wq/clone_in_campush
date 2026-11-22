import { useId } from "react";
import { Desk, INK, LiftShadow, MarkFrame, PAPER, RULE, YOU, YOU_LETTERS, type MarkProps } from "./papers";

/** Never Have I Ever: a folded chit on the desk, "never" struck out in your pen: I have. */
export function NeverHaveIEver({ title, className }: MarkProps) {
  const lift = `${useId()}-lift`;
  return (
    <MarkFrame title={title} className={className}>
      <Desk />
      <LiftShadow id={lift} />
      <g transform="rotate(-8 32 32)">
        <rect x="9" y="17" width="46" height="30" rx="2" fill={PAPER} filter={`url(#${lift})`} />
        <path d="M9 32H55" stroke={RULE} strokeWidth="1" strokeDasharray="2 2" />
        <text x="32" y="30" textAnchor="middle" className="font-display" fontSize="11.5" fill={INK}>
          never
        </text>
        <path d="M17 26.5L47 24.5" stroke={YOU} strokeWidth="2.2" strokeLinecap="round" />
        <text x="32" y="43" textAnchor="middle" className="font-shout" fontSize="9" fill={YOU_LETTERS}>
          I HAVE
        </text>
      </g>
    </MarkFrame>
  );
}
