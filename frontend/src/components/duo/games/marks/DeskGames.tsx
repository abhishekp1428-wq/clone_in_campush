import { INK, MarkFrame, PAPER, Paper, THEM, YOU, type MarkProps } from "./papers";

/** A corner of a chessboard: ink squares, your rani knight facing their king. */
export function Chess({ title, className }: MarkProps) {
  const dark = [
    [8, 8], [32, 8], [20, 20], [44, 20], [8, 32], [32, 32], [20, 44], [44, 44],
  ];
  return (
    <MarkFrame title={title} className={className}>
      <Paper />
      <rect x="8" y="8" width="48" height="48" fill="none" stroke={INK} strokeWidth="1.4" />
      <g fill={THEM} opacity=".85">
        {dark.map(([x, y]) => (
          <rect key={`${x}-${y}`} x={x} y={y} width="12" height="12" />
        ))}
      </g>
      {/* Your knight, drawn in the rani pen. */}
      <path
        d="M14 52h12v-3l-2-1c0-4 2-7 3-10l-5-6-5 2-2 4 3 1 3-2c0 4-3 8-4 12l-3 1z"
        fill={YOU}
        stroke={PAPER}
        strokeWidth="1"
      />
      {/* Their king: a cross on a little crown. */}
      <path d="M44 12v6m-3-3h6M39 27h10l-2-6h-6z" stroke={PAPER} strokeWidth="1.8" fill={THEM} />
    </MarkFrame>
  );
}

/** Ludo's home corner: a token out on the track in your pen, theirs waiting, and the die. */
export function Ludo({ title, className }: MarkProps) {
  return (
    <MarkFrame title={title} className={className}>
      <Paper />
      <rect x="8" y="8" width="22" height="22" rx="3" fill="none" stroke={YOU} strokeWidth="2" />
      <rect x="34" y="34" width="22" height="22" rx="3" fill="none" stroke={THEM} strokeWidth="2" />
      <path d="M34 8v22M42 8v22M8 34h22M8 42h22" stroke={INK} strokeWidth="1" />
      <circle cx="19" cy="19" r="4.5" fill={YOU} />
      <circle cx="45" cy="45" r="4.5" fill={THEM} />
      <circle cx="38" cy="20" r="3.5" fill={YOU} />
      <rect x="44" y="12" width="14" height="14" rx="3" fill={PAPER} stroke={INK} strokeWidth="1.4" />
      <g fill={INK}>
        <circle cx="48" cy="16" r="1.3" />
        <circle cx="54" cy="22" r="1.3" />
        <circle cx="51" cy="19" r="1.3" />
      </g>
    </MarkFrame>
  );
}
