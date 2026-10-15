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
