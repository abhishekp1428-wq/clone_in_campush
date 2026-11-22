import { MarkFrame, PAPER, Paper, THEM, YOU, type MarkProps } from "./papers";

/** Guess Me: their eye on you, and your tick for a guess they got right. */
export function GuessMe({ title, className }: MarkProps) {
  return (
    <MarkFrame title={title} className={className}>
      <Paper />
      <path
        d="M7 36C15 24 24 20 32 20s17 4 25 16C49 47 40 51 32 51S15 47 7 36z"
        fill="none"
        stroke={THEM}
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <circle cx="32" cy="35.5" r="9" fill="none" stroke={THEM} strokeWidth="1.8" />
      <circle cx="32" cy="35.5" r="4" fill={THEM} />
      <circle cx="34.2" cy="33.4" r="1.3" fill={PAPER} />
      <path d="M43 11l4 4 9-10" fill="none" stroke={YOU} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </MarkFrame>
  );
}
