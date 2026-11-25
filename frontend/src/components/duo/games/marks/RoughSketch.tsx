import { useId } from "react";
import { Desk, LiftShadow, MarkFrame, PAPER, RULE, THEM, YOU, YOU_LETTERS, type MarkProps } from "./papers";

/** A loose sheet on the desk, with a quick chai cup in two inks. */
export function RoughSketch({ title, className }: MarkProps) {
  const lift = `${useId()}-lift`;
  return (
    <MarkFrame title={title} className={className}>
      <Desk />
      <LiftShadow id={lift} />
      <path d="M10 8H54V56H10Z" fill={PAPER} filter={`url(#${lift})`} />
      <path d="M10 51H54" stroke={RULE} strokeWidth="1" />
      <path d="M22 24h17l-2 17H24zM21 24c0-4 19-4 19 0" fill="none" stroke={THEM} strokeWidth="2" strokeLinejoin="round" />
      <path d="M39 28h4c5 0 5 9 0 9h-5" fill="none" stroke={YOU} strokeWidth="2" strokeLinecap="round" />
      <path d="M26 29c3-2 5 2 8 0" fill="none" stroke={YOU} strokeWidth="1.7" strokeLinecap="round" />
      <text x="16" y="52" className="font-shout" fontSize="8" fill={YOU_LETTERS}>chai?</text>
      <path d="M44 17l2 2 4-5" fill="none" stroke={THEM} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </MarkFrame>
  );
}
