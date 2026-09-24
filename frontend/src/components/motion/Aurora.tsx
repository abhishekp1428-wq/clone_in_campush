import { cn } from "@/lib/utils";

type AuroraTone = "night" | "dawn";

interface Blob {
  className: string;
  color: string;
}

// Big soft colour fields that drift slowly. They're plain radial gradients
// moved with transforms (no blur filter), so they cost almost nothing to animate.
const BLOBS: Record<AuroraTone, readonly Blob[]> = {
  /** Over the dark plum celebration. */
  night: [
    { className: "-left-[45%] -top-[25%] h-[80%] w-[140%] animate-aurora-a", color: "hsl(350 82% 60% / 0.42)" },
    { className: "-right-[55%] top-[22%] h-[70%] w-[130%] animate-aurora-b", color: "hsl(38 90% 62% / 0.26)" },
    { className: "-bottom-[30%] -left-[35%] h-[70%] w-[130%] animate-aurora-c", color: "hsl(285 60% 58% / 0.38)" },
  ],
  /** Over the warm cream Discover arrival. */
  dawn: [
    { className: "-left-[40%] -top-[20%] h-[70%] w-[130%] animate-aurora-a", color: "hsl(350 90% 80% / 0.55)" },
    { className: "-right-[50%] top-[30%] h-[65%] w-[120%] animate-aurora-b", color: "hsl(36 95% 78% / 0.5)" },
    { className: "-bottom-[25%] -left-[30%] h-[60%] w-[120%] animate-aurora-c", color: "hsl(12 90% 82% / 0.4)" },
  ],
};

/** A slowly drifting colour backdrop. Fills its nearest positioned parent. */
export function Aurora({ tone, className }: { tone: AuroraTone; className?: string }) {
  return (
    <div aria-hidden className={cn("pointer-events-none absolute inset-0 overflow-hidden", className)}>
      {BLOBS[tone].map((blob) => (
        <span
          key={blob.className}
          className={cn("absolute rounded-full will-change-transform", blob.className)}
          style={{ background: `radial-gradient(closest-side, ${blob.color}, transparent)` }}
        />
      ))}
    </div>
  );
}
