import { INK, MarkFrame, MUTED, Paper, THEM, YOU, type MarkProps } from "./papers";

/** This or That: the two words on a card, yours ringed, theirs ticked. */
export function ThisOrThat({ title, className }: MarkProps) {
  return (
    <MarkFrame title={title} className={className}>
      <Paper />
      <text x="32" y="25" textAnchor="middle" className="font-shout" fontSize="15" fill={INK}>
        THIS
      </text>
      <text x="32" y="37.5" textAnchor="middle" className="font-display" fontSize="9" fill={MUTED}>
        or
      </text>
      <text x="30" y="53" textAnchor="middle" className="font-shout" fontSize="15" fill={INK}>
        THAT
      </text>
      <path d="M15 19c3-8 31-9 35-2s-5 11-19 11S11 26 15 19z" fill="none" stroke={YOU} strokeWidth="1.9" strokeLinecap="round" />
      <path d="M46 47l3.5 3.5 7-9" fill="none" stroke={THEM} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
    </MarkFrame>
  );
}
