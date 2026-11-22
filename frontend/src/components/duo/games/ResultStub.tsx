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
    // As wide as its words need, at least a ticket's width, never wider than the column.
    <div className={cn("w-max min-w-[min(250px,100%)] max-w-full card-shadow", className)} style={{ rotate: "-3deg" }}>
      <Stub
        title={title}
        line={line}
        tone={tone === "gold" ? "marigold" : "paper"}
        className={cn(
          "max-w-none px-6 pb-4 pt-[22px] [--notch-y:58%] [&>span:last-child]:text-[0.9375rem] [&>span:last-child]:font-semibold",
          // Big, but capped at large text sizes; its lines break between words only.
          "[&>span:first-child]:text-[clamp(26px,10vw,2.3rem)] [&>span]:[overflow-wrap:break-word] [&>span]:[word-break:normal]",
        )}
      />
    </div>
  );
}
