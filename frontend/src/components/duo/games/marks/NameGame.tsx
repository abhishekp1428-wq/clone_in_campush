import { useId } from "react";
import { INK, MarkFrame, MUTED, PAPER, RuledPaper, YOU, YOU_LETTERS, type MarkProps } from "./papers";

/** Name Place Animal Thing: the four columns on ruled paper, and this round's letter ringed. */
export function NameGame({ title, className }: MarkProps) {
  const ruled = `${useId()}-ruled`;
  return (
    <MarkFrame title={title} className={className}>
      <RuledPaper id={ruled} />
      <g className="font-shout" fontSize="8" fill={INK} textAnchor="middle">
        <text x="11" y="13">
          N
        </text>
        <text x="25" y="13">
          P
        </text>
        <text x="39" y="13">
          A
        </text>
        <text x="53" y="13">
          T
        </text>
      </g>
      <path d="M18 5V60M32 5V60M46 5V60" stroke={MUTED} strokeWidth=".8" />
      <circle cx="32" cy="38" r="14" fill={PAPER} stroke={YOU} strokeWidth="2.2" />
      <text x="32" y="46" textAnchor="middle" className="font-display" fontSize="19" fill={YOU_LETTERS}>
        M
      </text>
    </MarkFrame>
  );
}
