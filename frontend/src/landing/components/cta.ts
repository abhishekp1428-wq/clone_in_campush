import { cn } from "@/lib/utils";

export type CtaTone = "rani" | "ink" | "paper" | "ghost" | "ghostInk";
export type CtaSize = "md" | "lg";

const TONES: Record<CtaTone, string> = {
  rani: "bg-primary text-ink hover:bg-[hsl(339_100%_65%)]",
  ink: "bg-ink text-paper hover:bg-[hsl(307_56%_15%)]",
  paper: "bg-paper text-ink hover:bg-white",
  ghost: "text-foreground ring-1 ring-foreground/30 hover:ring-foreground/70",
  ghostInk: "text-ink ring-1 ring-ink/40 hover:ring-ink",
};

/** The look every call to action on the page shares, link or button. */
export function ctaClasses(tone: CtaTone = "rani", size: CtaSize = "md", className?: string): string {
  return cn(
    "group inline-flex items-center justify-center gap-2 rounded-full font-semibold outline-hidden transition-[color,background-color,box-shadow,transform] duration-200 active:scale-[0.98]",
    "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
    size === "lg" ? "min-h-14 px-7 text-[1.1rem]" : "min-h-11 px-5 text-[1rem]",
    TONES[tone],
    className,
  );
}
