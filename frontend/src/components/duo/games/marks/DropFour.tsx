import { MarkFrame, PAPER, Paper, THEM, YOU, YOU_LETTERS, type MarkProps } from "./papers";

/** The two pens, stacked in a little Drop Four board. */
export function DropFour({ title, className }: MarkProps) {
  return (
    <MarkFrame title={title} className={className}>
      <Paper />
      <rect x="9" y="9" width="46" height="46" rx="8" fill={THEM} />
      <g fill={PAPER}>
        <circle cx="20" cy="20" r="6" />
        <circle cx="32" cy="20" r="6" />
        <circle cx="44" cy="20" r="6" />
        <circle cx="20" cy="32" r="6" />
        <circle cx="32" cy="32" r="6" />
        <circle cx="44" cy="32" r="6" />
        <circle cx="20" cy="44" r="6" />
      </g>
      <circle cx="32" cy="44" r="6" fill={YOU} />
      <text x="32" y="47" textAnchor="middle" className="font-shout" fontSize="8" fill={YOU_LETTERS}>Y</text>
      <circle cx="44" cy="44" r="6" fill={THEM} stroke={PAPER} strokeWidth="1" />
      <text x="44" y="47" textAnchor="middle" className="font-shout" fontSize="8" fill={PAPER}>K</text>
    </MarkFrame>
  );
}
