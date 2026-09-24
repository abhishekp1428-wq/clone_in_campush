import { cn } from "@/lib/utils";

/** The heart-and-mortarboard app mark. Decorative: hidden from screen readers. */
export function LogoMark({ className = "h-9 w-9" }: { className?: string }) {
  return (
    <span
      className={cn(
        "relative inline-flex items-center justify-center rounded-2xl gradient-ink text-white",
        className,
      )}
      aria-hidden
    >
      <span className="absolute inset-0 rounded-2xl ring-1 ring-white/10" />
      <svg viewBox="0 0 100 100" className="h-[68%] w-[68%]">
        <path
          d="M50 90 C 28 71 13 57 13 40 C 13 28.5 21.5 20 32 20 C 39.5 20 46.5 24.5 50 31 C 53.5 24.5 60.5 20 68 20 C 78.5 20 87 28.5 87 40 C 87 57 72 71 50 90 Z"
          fill="hsl(36 60% 99%)"
        />
        <path d="M50 7 L79 18.5 50 30 21 18.5 Z" fill="hsl(38 72% 56%)" />
        <path
          d="M38 26.5 v9 c 0 4 5.4 7 12 7 s 12 -3 12 -7 v-9 l -12 4.5 Z"
          fill="hsl(38 60% 46%)"
        />
        <path
          d="M79 18.5 v13"
          stroke="hsl(38 72% 56%)"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
        <circle cx="79" cy="34.5" r="2.8" fill="hsl(38 72% 56%)" />
      </svg>
    </span>
  );
}

interface WordmarkProps {
  className?: string;
  onDark?: boolean;
}

export function Wordmark({ className = "", onDark = false }: WordmarkProps) {
  return (
    <span
      className={cn(
        "font-display text-[1.3rem] leading-none tracking-tight",
        onDark ? "text-white" : "text-foreground",
        className,
      )}
    >
      Campus <span className="italic text-primary">Crush</span>
    </span>
  );
}

interface LogoProps {
  className?: string;
  onDark?: boolean;
  showWord?: boolean;
  markClass?: string;
}

export function Logo({
  className = "",
  onDark = false,
  showWord = true,
  markClass = "h-9 w-9",
}: LogoProps) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark className={markClass} />
      {showWord && <Wordmark onDark={onDark} />}
    </span>
  );
}
