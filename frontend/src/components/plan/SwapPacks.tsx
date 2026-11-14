import { Loader2, Zap } from "lucide-react";
import { useEffect, useState } from "react";
import { InlineError } from "@/components/ui/Feedback";
import { useToast } from "@/components/ui/use-toast";
import { cn } from "@/lib/utils";
import { paymentService, type SwapPack } from "@/services";
import { describeError } from "@/services/api";

/** Paise to "₹19". */
function rupees(paise: number): string {
  const whole = Math.floor(paise / 100);
  const rest = paise % 100;
  return rest === 0 ? `₹${whole}` : `₹${whole}.${String(rest).padStart(2, "0")}`;
}

interface SwapPacksProps {
  /** Buys the pack through Razorpay; resolves true when the swaps arrived. */
  onBuy: (packId: string) => Promise<boolean>;
  busy: boolean;
  /** The label for whatever stage the purchase is at, while `busy`. */
  busyLabel: string;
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
export function SwapPacks({ onBuy, busy, busyLabel }: SwapPacksProps) {
  const { toast } = useToast();
  const [packs, setPacks] = useState<SwapPack[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [wanted, setWanted] = useState<string | null>(null);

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

  const buy = async (pack: SwapPack) => {
    setWanted(pack.id);
    try {
      if (await onBuy(pack.id)) {
        toast({ title: `${pack.swaps} swaps added`, description: "They never expire." });
      }
    } finally {
      setWanted(null);
    }
  };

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
          const working = busy && wanted === pack.id;
          return (
            <li key={pack.id}>
              <button
                type="button"
                onClick={() => void buy(pack)}
                disabled={busy}
                className={cn(
                  "flex min-h-[5.5rem] w-full flex-col items-center justify-center gap-1 rounded-2xl bg-card px-2 py-3 ring-1 ring-border transition",
                  "disabled:opacity-60 tap hover:ring-primary/40",
                )}
              >
                {working ? (
                  <Loader2 className="h-5 w-5 animate-spin text-primary-ink" aria-hidden />
                ) : (
                  <Zap className="h-5 w-5 text-primary-ink" aria-hidden />
                )}
                <span className="text-sm font-semibold">
                  {working ? busyLabel : `${pack.swaps} swaps`}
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
