import { cn } from "@/lib/utils";

const TONES = {
  paper: "bg-paper",
  marigold: "bg-marigold",
  rani: "bg-primary",
} as const;

interface StubProps {
  /** The big line on the stub. */
  title: string;
  /** The small line under the tear. */
  line: string;
  tone?: keyof typeof TONES;
  className?: string;
}

/** A tear-off ticket: what a campus keeps. The notches come from `.stub`. */
export function Stub({ title, line, tone = "paper", className }: StubProps) {
  return (
    <span
      className={cn(
        "stub block w-full max-w-[17rem] px-6 pb-4 pt-5 text-center text-ink",
        TONES[tone],
        className,
      )}
    >
      <span className="font-shout block text-[2rem] uppercase leading-none">{title}</span>
      <span className="mt-[0.95rem] block border-t-2 border-dashed border-ink/30 pt-2.5 text-[0.95rem] font-medium leading-tight">
        {line}
      </span>
    </span>
  );
}
