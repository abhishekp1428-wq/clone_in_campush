import { useId } from "react";
import { GraphPaper, MarkFrame, THEM, YOU, type MarkProps } from "./papers";

/** A little three by three board, with the middle X and O waiting to be played. */
export function TicTacToe({ title, className }: MarkProps) {
  const graph = `${useId()}-graph`;
  return (
    <MarkFrame title={title} className={className}>
      <GraphPaper id={graph} />
      <path d="M23 12V52M41 12V52M12 23H52M12 41H52" stroke={THEM} strokeWidth="1.7" />
      <path d="M16 16l8 8m0-8-8 8" stroke={THEM} strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="32" cy="32" r="5" fill="none" stroke={YOU} strokeWidth="2.5" />
    </MarkFrame>
  );
}
