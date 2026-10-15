import { ArrowRight } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";

type Tone = "ink" | "rose" | "light" | "ghost" | "ghostLight";

const TONES: Record<Tone, string> = {
  ink: "bg-foreground text-background hover:bg-foreground/90",
  rose: "gradient-rose-deep text-white shadow-[0_14px_34px_-14px_hsl(350_78%_55%/0.7)]",
  light: "bg-white text-foreground hover:bg-white/90",
  ghost: "text-foreground ring-1 ring-foreground/15 hover:ring-foreground/40",
  ghostLight: "text-white ring-1 ring-white/25 hover:ring-white/60",
};

interface CtaLinkProps {
  children: ReactNode;
  /** A route in the app (react-router), or `#section` on this page. */
  to: string;
  tone?: Tone;
  size?: "md" | "lg";
  arrow?: boolean;
  className?: string;
}

/**
 * The page's buttons. App routes navigate in-app; `#anchors` scroll to a
 * section. The arrow slides a touch further on hover.
 */
export function CtaLink({ children, to, tone = "ink", size = "md", arrow = true, className }: CtaLinkProps) {
  const classes = cn(
    "group inline-flex items-center justify-center gap-2 rounded-full font-semibold outline-none transition-[color,background-color,border-color,box-shadow,transform] duration-200 active:scale-[0.98]",
    "focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background",
    size === "lg" ? "min-h-12 sm:min-h-14 px-6 sm:px-7 text-[0.95rem] sm:text-[0.98rem]" : "min-h-10 sm:min-h-11 px-4 sm:px-5 text-sm",
    TONES[tone],
    className,
  );
  const content = (
    <>
      {children}
      {arrow && (
        <ArrowRight
          className="h-4 w-4 transition-transform duration-300 ease-out group-hover:translate-x-1"
          aria-hidden
        />
      )}
    </>
  );
  return to.startsWith("#") ? (
    <a href={to} className={classes}>
      {content}
    </a>
  ) : (
    <Link to={to} className={classes}>
      {content}
    </Link>
  );
}
