import { MarkFrame, Paper, THEM, YOU, type MarkProps } from "./papers";

/** Who's More Likely: the two of you, and an arrow from each pen at the one it means. */
export function WhoMoreLikely({ title, className }: MarkProps) {
  return (
    <MarkFrame title={title} className={className}>
      <Paper />
      <g fill="none" stroke={THEM} strokeWidth="1.9" strokeLinecap="round">
        <circle cx="18" cy="42" r="6.5" />
        <path d="M7 62c2-8 20-8 22 0" />
        <circle cx="46" cy="42" r="6.5" />
        <path d="M35 62c2-8 20-8 22 0" />
        <path d="M58 6c-2 8-5 15-10 23" />
        <path d="M45.5 24.5l2.4 5.3 5.2-2.8" />
      </g>
      <g fill="none" stroke={YOU} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
        <path d="M6 7C19 8 34 15 41 30" />
        <path d="M35.6 28.6l5.5 1.9 1.3-5.7" />
      </g>
    </MarkFrame>
  );
}
