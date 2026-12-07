import { motion } from "framer-motion";

const BAR = "absolute inset-0 origin-left bg-[hsl(var(--mor))]";

/** The time left: a thin mor bar running down to nothing, with the seconds beside it. */
export function RoundTimer({
  deadline,
  seconds,
  totalMs,
  reduce,
}: {
  deadline: number | null;
  seconds: number;
  totalMs: number;
  reduce: boolean;
}) {
  const left = deadline === null ? totalMs : Math.min(Math.max(deadline - Date.now(), 0), totalMs);
  return (
    <div className="mx-5 mt-4 flex items-center gap-3">
      <div aria-hidden className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
        {reduce || deadline === null ? (
          <div className={BAR} style={{ transform: `scaleX(${(seconds * 1000) / totalMs})` }} />
        ) : (
          <motion.div
            key={deadline}
            className={BAR}
            initial={{ scaleX: left / totalMs }}
            animate={{ scaleX: 0 }}
            transition={{ duration: left / 1000, ease: "linear" }}
          />
        )}
      </div>
      <span className="w-8 text-right font-title text-[0.9375rem] tabular-nums">{seconds}</span>
    </div>
  );
}
