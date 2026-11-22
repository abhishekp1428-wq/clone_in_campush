import { useId } from "react";
import { GOLD, GraphPaper, MarkFrame, THEM, YOU, type MarkProps } from "./papers";

/** Campus Bingo: the card mid-game, your crosses, their rings, and the squares you share in marigold. */
export function CampusBingo({ title, className }: MarkProps) {
  const graph = `${useId()}-graph`;
  return (
    <MarkFrame title={title} className={className}>
      <GraphPaper id={graph} />
      <g fill={GOLD}>
        <rect x="20" y="8" width="12" height="12" />
        <rect x="44" y="32" width="12" height="12" />
        <rect x="8" y="44" width="12" height="12" />
      </g>
      <g fill="none" stroke={THEM} strokeWidth="1.5">
        <rect x="8" y="8" width="48" height="48" />
        <path d="M20 8V56M32 8V56M44 8V56M8 20H56M8 32H56M8 44H56" />
      </g>
      <g fill="none" stroke={YOU} strokeWidth="2" strokeLinecap="round">
        <path d="M10.5 10.5l7 7M17.5 10.5l-7 7" />
        <path d="M34.5 22.5l7 7M41.5 22.5l-7 7" />
        <path d="M22.5 46.5l7 7M29.5 46.5l-7 7" />
      </g>
      <g fill="none" stroke={THEM} strokeWidth="1.8">
        <circle cx="50" cy="14" r="3.6" />
        <circle cx="26" cy="38" r="3.6" />
      </g>
    </MarkFrame>
  );
}
