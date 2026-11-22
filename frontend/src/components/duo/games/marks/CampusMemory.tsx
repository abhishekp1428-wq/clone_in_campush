import { useId } from "react";
import { DESK, Desk, GOLD, INK, LiftShadow, MarkFrame, PAPER, THEM, YOU, type MarkProps } from "./papers";

/** Campus Memories: a polaroid of the campus at night held by photo corners, captioned in both pens. */
export function CampusMemory({ title, className }: MarkProps) {
  const lift = `${useId()}-lift`;
  return (
    <MarkFrame title={title} className={className}>
      <Desk />
      <LiftShadow id={lift} />
      <g transform="rotate(-6 32 32)">
        <rect x="13" y="6" width="38" height="50" rx="1" fill={PAPER} filter={`url(#${lift})`} />
        <rect x="16.5" y="9.5" width="31" height="30" fill={INK} />
        <circle cx="41" cy="16" r="3.4" fill={GOLD} />
        <path d="M16.5 39.5V31h6v-4h5v-6l4.5-4 4.5 4v6h5v4h6v8.5z" fill={DESK} />
        <circle cx="32" cy="23.5" r="1.6" fill={INK} />
        <g fill={GOLD}>
          <rect x="19" y="34" width="2" height="2.4" />
          <rect x="29.5" y="30" width="2" height="2.4" />
          <rect x="42.5" y="34" width="2" height="2.4" />
        </g>
        <path d="M19 46c3-1.6 4.5 1.6 7.5 0s4.5-1.6 7.5 0 4.5 1.6 7.5 0" fill="none" stroke={YOU} strokeWidth="1.8" strokeLinecap="round" />
        <path d="M19 51.5c3-1.6 4.5 1.6 7.5 0s4.5-1.6 7.5 0" fill="none" stroke={THEM} strokeWidth="1.6" strokeLinecap="round" />
        <g fill={INK}>
          <path d="M11.5 4.5h8l-8 8z" />
          <path d="M52.5 4.5h-8l8 8z" />
          <path d="M11.5 57.5h8l-8-8z" />
          <path d="M52.5 57.5h-8l8-8z" />
        </g>
      </g>
    </MarkFrame>
  );
}
