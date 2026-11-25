import { useId } from "react";
import { GraphPaper, MarkFrame, THEM, YOU, YOU_LETTERS, type MarkProps } from "./papers";

/** A tiny box closed in rani, with both players' first letters inside. */
export function DotsAndBoxes({ title, className }: MarkProps) {
  const graph = `${useId()}-graph`;
  return (
    <MarkFrame title={title} className={className}>
      <GraphPaper id={graph} />
      <path d="M16 16H46V46H16V16M31 16V46M16 31H46" fill="none" stroke={THEM} strokeWidth="1.8" />
      <path d="M16 16H31" fill="none" stroke={YOU} strokeWidth="3" strokeLinecap="round" />
      <text x="23.5" y="28" textAnchor="middle" className="font-shout" fontSize="9" fill={YOU_LETTERS}>Y</text>
      <text x="38.5" y="43" textAnchor="middle" className="font-shout" fontSize="9" fill={THEM}>K</text>
    </MarkFrame>
  );
}
