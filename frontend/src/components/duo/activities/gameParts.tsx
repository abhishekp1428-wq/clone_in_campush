/*
 * Small parts the Duo's game screens share: your pen, and the line that says
 * a call failed.
 */

/** Your pen: what you circle, in rani. */
export const PEN_MINE = "hsl(var(--primary))";

/** The message from a call that failed: plain centred text beside the action it belongs to. */
export function Problem({ error }: { error: string | null }) {
  return error ? (
    <p role="alert" className="mb-3 text-center text-sm">
      {error}
    </p>
  ) : null;
}
