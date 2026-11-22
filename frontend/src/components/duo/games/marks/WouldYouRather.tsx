import { MarkFrame, Paper, THEM, YOU, type MarkProps } from "./papers";

/** Would You Rather: a fork in the path; you took one way (dotted, filled), they took the other. */
export function WouldYouRather({ title, className }: MarkProps) {
  return (
    <MarkFrame title={title} className={className}>
      <Paper />
      <path
        d="M32 60V40M32 40C32 31 22 27 17 14M32 40C32 31 42 27 47 14"
        fill="none"
        stroke={THEM}
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <circle cx="16" cy="10" r="4.5" fill={YOU} />
      <circle cx="48" cy="10" r="4.2" fill="none" stroke={THEM} strokeWidth="2" />
      <g fill={YOU}>
        <circle cx="28.6" cy="33.5" r="1.4" />
        <circle cx="24.6" cy="28.4" r="1.4" />
        <circle cx="21.4" cy="22.6" r="1.4" />
      </g>
    </MarkFrame>
  );
}
