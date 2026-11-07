import { cn } from "@/lib/utils";

/** The Campus Crush 3D curved heart mark. */
export function LogoMark({ className = "h-9 w-9" }: { className?: string }) {
  return (
    <span
      className={cn(
        "relative inline-flex items-center justify-center shrink-0 overflow-hidden",
        className,
      )}
      aria-hidden
    >
      <img
        src="/logo.png"
        alt="Campus Crush"
        className="h-full w-full object-contain drop-shadow-sm select-none"
      />
    </span>
  );
}

type LogoTone = "board" | "ink";

interface WordmarkProps {
  className?: string;
  /** "ink" is for a bright sheet, where rani words would disappear. */
  tone?: LogoTone;
}

export function Wordmark({ className = "", tone = "board" }: WordmarkProps) {
  return (
    <span
      className={cn(
        "font-display text-[1.4rem] leading-none",
        tone === "ink" ? "text-ink" : "text-foreground",
        className,
      )}
    >
      Campus <span className={tone === "ink" ? undefined : "text-primary"}>Crush</span>
    </span>
  );
}

interface LogoProps {
  className?: string;
  tone?: LogoTone;
  showWord?: boolean;
  markClass?: string;
}

export function Logo({
  className = "",
  tone = "board",
  showWord = true,
  markClass = "h-9 w-9",
}: LogoProps) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark className={markClass} />
      {showWord && <Wordmark tone={tone} />}
    </span>
  );
}
