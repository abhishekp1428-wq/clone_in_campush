import { useId } from "react";
import { Desk, GOLD, INK, MarkFrame, PAPER, RULE, YOU, YOU_LETTERS, type MarkProps } from "./papers";

/** A flower with one petal fallen, and the guessed letter left on paper. */
export function Petals({ title, className }: MarkProps) {
  const paper = `${useId()}-paper`;
  return (
    <MarkFrame title={title} className={className}>
      <Desk />
      <defs>
        <pattern id={paper} width="64" height="9" patternUnits="userSpaceOnUse">
          <rect width="64" height="9" fill={PAPER} />
          <path d="M0 8.5H64" stroke={RULE} strokeWidth="1" />
        </pattern>
      </defs>
      <rect x="4" y="4" width="56" height="56" rx="3" fill={`url(#${paper})`} />
      <g fill={GOLD} stroke={YOU} strokeWidth="1.2">
        <ellipse cx="32" cy="15" rx="4.5" ry="8" />
        <ellipse cx="32" cy="15" rx="4.5" ry="8" transform="rotate(51 32 29)" />
        <ellipse cx="32" cy="15" rx="4.5" ry="8" transform="rotate(103 32 29)" />
        <ellipse cx="32" cy="15" rx="4.5" ry="8" transform="rotate(154 32 29)" />
        <ellipse cx="32" cy="15" rx="4.5" ry="8" transform="rotate(206 32 29)" />
        <ellipse cx="32" cy="15" rx="4.5" ry="8" transform="rotate(257 32 29)" />
        <ellipse cx="32" cy="15" rx="4.5" ry="8" transform="rotate(309 32 29)" />
      </g>
      <circle cx="32" cy="29" r="6" fill={INK} />
      <path d="M32 35v14m0-7-8 5m8-5 8 5" fill="none" stroke={INK} strokeWidth="2" strokeLinecap="round" />
      <ellipse cx="48" cy="49" rx="4" ry="2" fill={GOLD} />
      <text x="12" y="55" className="font-shout" fontSize="10" fill={YOU_LETTERS}>A</text>
    </MarkFrame>
  );
}
