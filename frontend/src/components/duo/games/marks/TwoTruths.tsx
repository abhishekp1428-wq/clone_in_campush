import { useId } from "react";
import { MARGIN, MarkFrame, RuledPaper, THEM, YOU, type MarkProps } from "./papers";

/** Two Truths: their three lines on notebook paper, the lie struck through in your pen. */
export function TwoTruths({ title, className }: MarkProps) {
  const ruled = `${useId()}-ruled`;
  return (
    <MarkFrame title={title} className={className}>
      <RuledPaper id={ruled} />
      <path d="M11 0V64" stroke={MARGIN} strokeWidth="1.2" />
      <g fill="none" stroke={THEM} strokeWidth="1.6" strokeLinecap="round">
        <path d="M17 16c4-2 6 2 10 0s6-2 10 0 6 2 10 0 4-1 7 0" />
        <path d="M17 34c4-2 6 2 10 0s6-2 10 0 6 2 9 0" />
        <path d="M17 52c4-2 6 2 10 0s6-2 10 0 6 2 10 0 4-1 6 0" />
      </g>
      <path d="M14 34.5L52 32.5" stroke={YOU} strokeWidth="2.6" strokeLinecap="round" />
    </MarkFrame>
  );
}
