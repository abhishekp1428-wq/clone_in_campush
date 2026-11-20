import { Stub } from "@/components/ui/Stub";
import { cn } from "@/lib/utils";

interface ResultStubProps {
  /** The big line: "Kavya won", "A draw". */
  title: string;
  /** Under the tear: the game, the score, the day ("Book Cricket · 23 to 22 · 20 Nov"). */
  line: string;
  /** Marigold for a game that's kept; plain paper otherwise. */
  tone: "gold" | "paper";
  className?: string;
}

/**
 * How a game ended, as the stub it leaves in Kept: big, and dropped a little
 * crooked. The stub's notches are a mask, which would clip its own shadow, so
 * the shadow sits on the box around it.
 */
export function ResultStub({ title, line, tone, className }: ResultStubProps) {
  return (
    <div className={cn("w-[250px] max-w-full card-shadow", className)} style={{ rotate: "-3deg" }}>
      <Stub
        title={title}
        line={line}
        tone={tone === "gold" ? "marigold" : "paper"}
        className="max-w-none px-6 pb-4 pt-[22px] [--notch-y:58%] [&>span:first-child]:text-[2.3rem] [&>span:last-child]:text-[0.9375rem] [&>span:last-child]:font-semibold"
      />
    </div>
  );
}
