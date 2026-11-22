import { formatShortDate } from "@/lib/date";
import { momentSource } from "@/lib/duo";
import { cn } from "@/lib/utils";
import type { SharedMoment } from "@/types";
import { SectionHead, TEXT_ACTION } from "./SectionHead";

/** How many of the latest moments the home keeps out. */
const SHOWN = 3;
/** Stubs are dropped on the board, not lined up. */
const TILTS = [-2.5, 2, -1] as const;

/** Under the tear: what happened, and when. A moment named after its game says what it was instead. */
function stubLine(moment: SharedMoment): string {
  const source = momentSource(moment);
  const what = moment.title === source ? moment.detail : moment.title.replace(/[.!]$/, "");
  return `${what} · ${formatShortDate(moment.createdAt)}`;
}

interface KeptStubsProps {
  moments: readonly SharedMoment[];
  /** Moments made after this are new since the last visit. */
  seenAt: number;
  onOpen: (moment: SharedMoment) => void;
  onAll: () => void;
}

/** Kept: what the two of you have done, as stubs, newest first. */
export function KeptStubs({ moments, seenAt, onOpen, onAll }: KeptStubsProps) {
  const latest = [...moments].sort((a, b) => b.createdAt - a.createdAt).slice(0, SHOWN);
  return (
    <section>
      <SectionHead
        title="Kept"
        action={
          moments.length > 0 ? (
            // "All 3" is short: 44px wide, its words at the right edge with the other heads' actions.
            <button type="button" onClick={onAll} className={cn(TEXT_ACTION, "min-w-11 justify-end text-[0.906rem]")}>
              All {moments.length}
            </button>
          ) : undefined
        }
      />
      {latest.length === 0 ? (
        <p className="px-7 pb-1.5 pt-[18px] text-center text-[0.9375rem] leading-[1.45] text-muted-foreground">
          Nothing kept yet. Finish a game and it lands here.
        </p>
      ) : (
        // The list scrolls sideways, which clips at its padding box. The padding
        // covers card-shadow's reach (14px down + 30px blur − 12px spread, 18px to
        // each side) plus a corner dropped by the 2.5° tilt; the margins give the
        // room back so the page keeps its rhythm.
        <ul role="list" className="no-scrollbar -mb-7 -mt-1 flex gap-3 overflow-x-auto px-5 pb-9 pt-2">
          {latest.map((moment, i) => {
            const isNew = moment.createdAt > seenAt;
            return (
              // The stub itself is masked (its notches), which would clip a shadow:
              // the paper's shadow sits on the box around it instead.
              <li key={moment.id} className="shrink-0 card-shadow" style={{ rotate: `${TILTS[i] ?? 0}deg` }}>
                <button
                  type="button"
                  onClick={() => onOpen(moment)}
                  className={cn(
                    "stub block w-[168px] px-[18px] pb-3 pt-4 text-center text-ink [--notch-y:58%]",
                    i % 2 === 0 ? "bg-marigold" : "bg-paper",
                  )}
                >
                  {/* Stops growing at 32px: the stub is 168px, and "CAMPUS" stays whole on it at 200% text. */}
                  <span className="block font-shout text-[min(1.55rem,32px)] uppercase leading-[0.95]">{momentSource(moment)}</span>
                  <span className="mt-3 block border-t-2 border-dashed border-ink/30 pt-2 text-[0.844rem] font-semibold leading-[1.25]">
                    {isNew && <span className="font-bold">New · </span>}
                    {stubLine(moment)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
