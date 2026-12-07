import { useId } from "react";
import { INK, MarkFrame, MUTED, PAPER, RuledPaper, THEM, YOU, YOU_LETTERS, type MarkProps } from "./papers";

/** A quiz card: four answers, yours ticked in rani, a stopwatch in the corner. */
export function QuizBattle({ title, className }: MarkProps) {
  const ruled = `${useId()}-ruled`;
  return (
    <MarkFrame title={title} className={className}>
      <RuledPaper id={ruled} />
      <g fill="none" stroke={INK} strokeWidth="1.3">
        <rect x="10" y="22" width="9" height="7" rx="2" />
        <rect x="10" y="33" width="9" height="7" rx="2" />
        <rect x="10" y="44" width="9" height="7" rx="2" />
      </g>
      <path d="M23 25.5h22M23 36.5h18M23 47.5h20" stroke={MUTED} strokeWidth="1.6" strokeLinecap="round" />
      <path d="M11 36l3 3 5-6" stroke={YOU} strokeWidth="2.4" fill="none" strokeLinecap="round" />
      <circle cx="49" cy="14" r="8" fill={PAPER} stroke={THEM} strokeWidth="1.6" />
      <path d="M49 9v5l3 2" stroke={THEM} strokeWidth="1.6" strokeLinecap="round" fill="none" />
    </MarkFrame>
  );
}

/** Seven tiles in a rack, and a word made from them ringed in rani. */
export function WordBattle({ title, className }: MarkProps) {
  const ruled = `${useId()}-ruled`;
  const letters = ["S", "T", "A", "R", "I", "N", "G"];
  return (
    <MarkFrame title={title} className={className}>
      <RuledPaper id={ruled} />
      <g className="font-shout" fontSize="6.5" textAnchor="middle">
        {letters.map((letter, i) => (
          <g key={letter}>
            <rect x={4 + i * 8.2} y="40" width="7.2" height="9" rx="1.5" fill={PAPER} stroke={THEM} strokeWidth="1" />
            <text x={7.6 + i * 8.2} y="47" fill={INK}>
              {letter}
            </text>
          </g>
        ))}
      </g>
      <rect x="14" y="12" width="36" height="15" rx="7.5" fill="none" stroke={YOU} strokeWidth="2" />
      <text x="32" y="23.5" textAnchor="middle" className="font-display" fontSize="10" fill={YOU_LETTERS}>
        RAIN
      </text>
    </MarkFrame>
  );
}
