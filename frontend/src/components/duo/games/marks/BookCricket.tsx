import { Desk, INK, MarkFrame, PAPER, RULE, THEM, YOU, YOU_LETTERS, type MarkProps } from "./papers";

/** Book Cricket: the book open on the desk, their 14 and the 6 you just turned, ringed. */
export function BookCricket({ title, className }: MarkProps) {
  return (
    <MarkFrame title={title} className={className}>
      <Desk />
      <path
        d="M32 15C24 10 14 10 5 13V52C14 49 24 49 32 53Z"
        fill={PAPER}
        stroke={THEM}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M32 15C40 10 50 10 59 13V52C50 49 40 49 32 53Z"
        fill={PAPER}
        stroke={THEM}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M10 21H27M10 26H25M10 31H27M37 21H54M37 26H52M37 31H54M37 36H49"
        stroke={RULE}
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <text x="9" y="46" className="font-shout" fontSize="10" fill={INK}>
        14
      </text>
      <text x="19.6" y="46" className="font-shout" fontSize="10" fill={YOU_LETTERS}>
        6
      </text>
      <path
        d="M17.6 41.5c0-4 6.5-5 7.4-1s-1.8 7.6-4.6 7.2-4-2.3-2.8-6.2"
        fill="none"
        stroke={YOU}
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </MarkFrame>
  );
}
