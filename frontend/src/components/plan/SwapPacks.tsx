import { Loader2, Zap } from "lucide-react";
import { useEffect, useState } from "react";
import { InlineError } from "@/components/ui/Feedback";
import { rupees } from "@/lib/money";
import { cn } from "@/lib/utils";
import { paymentService, type SwapPack } from "@/services";
import { describeError } from "@/services/api";

interface SwapPacksProps {
  /** Starts buying the pack (on our payment page, in the browser). */
  onBuy: (packId: string) => void;
  /** A payment is being set up or made: nothing else can be bought meanwhile. */
  busy: boolean;
  /** The pack whose order is being set up, if any. */
  startingId: string | null;
  /** Swaps can't be bought in this app (the iOS app): the packs are only shown. */
  forSale?: boolean;
}

/**
 * Extra swaps, bought on top of whatever plan a student is on.
 *
 * This is the answer to running out mid-week. The old one was to buy the whole
 * plan again, which charges a week's price for a handful of swaps and quietly
 * restarts the week — and while a plan is running, buying one is now refused
 * outright, so without this a student who ran out would have nothing to do but
 * wait.
 *
 * They are dearer per swap than any plan on purpose: an add-on is the
 * convenient option, never the cheap one, or nobody would subscribe at all.
 */
export function SwapPacks({ onBuy, busy, startingId, forSale = true }: SwapPacksProps) {
  const [packs, setPacks] = useState<SwapPack[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    paymentService
      .swapPacks(controller.signal)
      .then(setPacks)
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setProblem(describeError(error));
      });
    return () => controller.abort();
  }, []);

  if (problem) {
    return <InlineError title="Couldn't load add-on swaps." detail={problem} className="mt-8" />;
  }
  if (packs === null || packs.length === 0) return null;

  return (
    <section className="mt-9" aria-labelledby="add-on-swaps">
      <h2 id="add-on-swaps" className="font-title text-base">
        Need a few more swaps?
      </h2>
      <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
        Add them to whatever plan you're on. They never expire, and they're spent
        after your plan's own.
      </p>

      <ul className="mt-4 grid grid-cols-3 gap-2.5">
        {packs.map((pack) => {
          const working = startingId === pack.id;
          return (
            <li key={pack.id}>
              <button
                type="button"
                onClick={() => onBuy(pack.id)}
                disabled={busy || !forSale}
                aria-label={`Buy ${pack.swaps} swaps for ${rupees(pack.pricePaise)}`}
                className={cn(
                  "flex min-h-22 w-full flex-col items-center justify-center gap-1 rounded-2xl bg-card px-2 py-3 ring-1 ring-border transition",
                  "disabled:opacity-60 tap hover:ring-primary/40",
                )}
              >
                {working ? (
                  <Loader2 className="h-5 w-5 animate-spin text-primary-ink" aria-hidden />
                ) : (
                  <Zap className="h-5 w-5 text-primary-ink" aria-hidden />
                )}
                <span className="text-sm font-semibold">
                  {working ? "Setting up…" : `${pack.swaps} swaps`}
                </span>
                {!working && (
                  <span className="text-xs text-muted-foreground">{rupees(pack.pricePaise)}</span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
