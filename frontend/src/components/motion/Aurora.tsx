import { cn } from "@/lib/utils";

/**
 * Discs of flat paper, drifting slowly in the corners of the celebration moments,
 * clear of the words in the middle. They move on transform only.
 */
const DISCS = [
  { className: "right-[-44%] top-[-13%] h-[36%] aspect-square animate-aurora-a", color: "hsl(var(--primary))" },
  { className: "bottom-[-11%] left-[-42%] h-[30%] aspect-square animate-aurora-b", color: "hsl(var(--gold))" },
  { className: "bottom-[-20%] right-[6%] h-[26%] aspect-square animate-aurora-c", color: "hsl(332 66% 17%)" },
] as const;

/** A slowly drifting backdrop. Fills its nearest positioned parent. */
export function Aurora({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn("pointer-events-none absolute inset-0 overflow-hidden", className)}>
      {DISCS.map((disc) => (
        <span
          key={disc.className}
          className={cn("absolute rounded-full will-change-transform", disc.className)}
          style={{ backgroundColor: disc.color }}
        />
      ))}
    </div>
  );
}
