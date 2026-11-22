import { INK, MARGIN, MarkFrame, Paper, RULE, THEM, YOU, type MarkProps } from "./papers";

/** Questions: an index card, a question mark across the top, your reply and theirs on the lines below. */
export function Questions({ title, className }: MarkProps) {
  return (
    <MarkFrame title={title} className={className}>
      <Paper />
      <path d="M0 15.5H64" stroke={MARGIN} strokeWidth="1.4" />
      <path d="M0 26.5H64M0 37.5H64M0 48.5H64M0 59.5H64" stroke={RULE} strokeWidth="1" />
      <g transform="rotate(6 32 20)">
        <path
          d="M24 12.5c.4-5 4.3-8.2 9-8.2 5 0 8.6 3 8.6 7.4 0 4-2.6 5.8-5.4 7.4S32 22.1 32 26.5"
          fill="none"
          stroke={INK}
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="32" cy="32.5" r="1.8" fill={INK} />
      </g>
      <path
        d="M10 38.5v4.5c0 1.6 1 2.5 2.5 2.5H18M15.6 42.9l2.6 2.6-2.6 2.6"
        fill="none"
        stroke={YOU}
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M23 45.5c3-1.6 4.5 1.6 7.5 0s4.5-1.6 7.5 0 4.5 1.6 7.5 0 3.5-1 6 0"
        fill="none"
        stroke={YOU}
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <path d="M23 56.5c3-1.6 4.5 1.6 7.5 0s4.5-1.6 7.5 0 3.5 1 6 0" fill="none" stroke={THEM} strokeWidth="1.7" strokeLinecap="round" />
    </MarkFrame>
  );
}
