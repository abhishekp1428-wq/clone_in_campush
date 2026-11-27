import { cn } from "@/lib/utils";
import { PILL } from "./gameParts";

/**
 * An After dark game opened while either member has After dark off: a direct link,
 * or the other person switching it off mid-game. Said plainly, in the middle of
 * the page, with the one way on (spec, States: "After dark off").
 */
export function AfterDarkOff({ onBack }: { onBack: () => void }) {
  return (
    <div role="status" className="m-auto w-full px-6 py-10 text-center">
      <p className="font-title text-[1.125rem] leading-[1.3]">After dark is off in this Duo.</p>
      <div className="mt-6 flex justify-center">
        <button
          type="button"
          onClick={onBack}
          className={cn(PILL, "w-auto px-6 text-foreground ring-[1.5px] ring-inset ring-border")}
        >
          Back to games
        </button>
      </div>
    </div>
  );
}
