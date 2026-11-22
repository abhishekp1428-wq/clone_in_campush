import { MarkFrame, PAPER, Paper, THEM, YOU, type MarkProps } from "./papers";

/** Stone Paper Scissors: the three throws, and the stone you threw ringed in your pen. */
export function StonePaperScissors({ title, className }: MarkProps) {
  return (
    <MarkFrame title={title} className={className}>
      <Paper />
      <path d="M5 38c0-6 5-10 10-10s10 3 10 9-4 9-10 9-10-3-10-8z" fill={THEM} />
      <path
        d="M3.5 37c0-9 7-13.5 13-13.5s12.5 5 11.5 12.5-6.5 12-13.5 11.3S3.5 44 3.5 37z"
        fill="none"
        stroke={YOU}
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path d="M30 27h10l5 5v15H30z" fill={PAPER} stroke={THEM} strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M40 27v5h5" fill="none" stroke={THEM} strokeWidth="1.6" strokeLinejoin="round" />
      <g fill="none" stroke={THEM} strokeWidth="1.8" strokeLinecap="round">
        <circle cx="51" cy="45" r="3" />
        <circle cx="58.5" cy="45" r="3" />
        <path d="M52.6 42.4L59 25M57 42.4L50.4 25" />
      </g>
    </MarkFrame>
  );
}
