import { type CSSProperties, type ReactNode, startTransition, useEffect, useLayoutEffect, useRef, useState } from "react";
import { CROSSFADE_MS, DEAL } from "@/lib/motion";
import { cn } from "@/lib/utils";
import type { Choice } from "@/types";
import { ChartCard } from "./ChartCard";
import { stocksOf } from "./chartStocks";

/** A card as the pad shows it. */
export interface PadCard {
  id: string;
  prompt: string;
  /** Its two sides; null for a card this build doesn't have, which leaves its place empty. */
  labels: readonly [string, string] | null;
}

interface ChartPadProps {
  /** The whole hand, in order. */
  cards: readonly PadCard[];
  /** The card on top: the one to answer. Past the last, the pad is empty. */
  top: number;
  /** Your picks so far, by card: a ring round each. */
  picks: ReadonlyMap<string, { choice: Choice }>;
  /** The last card had focus when it was picked, so the next takes it. */
  keepFocus: boolean;
  reduce: boolean;
  onPick(id: string, side: Choice): void;
  /** In the cards' place, when there's no card there. */
  children: ReactNode;
}

/** How far each sheet of the pad peeks out below the one on it, and how much further in its sides are, in px. */
const DROP = 7;
const STEP = 9;

/** Past this many letters a question is set smaller: then every one in the deck fits the room kept for it, at 320px and up. */
const LONG_QUESTION = 28;

type Place = "gone" | "top" | "pad";

// The same functions in the same order, so one place runs into the next.
const AT: Readonly<Record<Place, string>> = {
  gone: "translate(-118%, -12px) rotate(-7deg) scale(1)",
  top: "translate(0%, 0px) rotate(var(--tilt)) scale(1)",
  // The pad's top sheet, where the card under the one being answered lies.
  pad: `translate(0%, ${DROP}px) rotate(0deg) scale(0.95)`,
};

/**
 * This or That's pad of chart paper, with the question above it: the card to
 * answer on top, the next ones peeking out below. A new `top` is the Deal: the
 * answered card slides off up and to the left, opaque, and the next rises.
 *
 * The next card is there before it's needed, blank, lying where the pad's top
 * sheet is, so a Deal only changes styles: CSS transitions run it, and it keeps
 * time while the phone is busy with the answer's reply. The card after that
 * comes (and the answered one goes) once the Deal is over.
 */
export function ChartPad({ cards, top, picks, keepFocus, reduce, onPick, children }: ChartPadProps) {
  // The card that was on top when the last Deal ended.
  const [settled, setSettled] = useState(top);
  useEffect(() => {
    if (settled === top) return;
    const timer = window.setTimeout(() => startTransition(() => setSettled(top)), DEAL.ms);
    return () => window.clearTimeout(timer);
  }, [settled, top]);

  const from = Math.min(settled, top);
  const held = cards.slice(from, Math.max(settled, top - 1) + 2).map((card, i) => ({ card, at: from + i }));
  const placeOf = (at: number): Place => (at < top ? "gone" : at === top ? "top" : "pad");

  return (
    <>
      {/* The same room for every question, so the pad never moves between cards. */}
      <div className="mx-5 mt-4 grid min-h-[4.9rem] items-end text-center font-display leading-[1.15]">
        {held.map(({ card, at }) => (
          <h1
            key={card.id}
            aria-hidden={at !== top || undefined}
            style={inkedIn(at === top)}
            className={cn(
              "[grid-area:1/1] [overflow-wrap:break-word] [word-break:normal]",
              card.prompt.length > LONG_QUESTION ? "text-[clamp(19px,6vw,1.4rem)]" : "text-[clamp(22px,8vw,1.75rem)]",
            )}
          >
            {card.prompt}
          </h1>
        ))}
      </div>

      <div className="relative mt-7 px-5 [overflow-x:clip]">
        {[2, 1]
          .filter((depth) => top + depth < cards.length)
          .map((depth) => (
            <Sheet key={depth} depth={depth} stocks={stocksOf(top + depth)} />
          ))}
        <div className="relative isolate grid min-h-[min(22rem,calc(var(--app-h)/2.4))]">
          {held.map(({ card, at }) =>
            card.labels === null ? null : (
              <Placed key={card.id} at={at} place={placeOf(at)} reduce={reduce} layer={cards.length - at}>
                <ChartCard
                  index={at}
                  prompt={card.prompt}
                  labels={card.labels}
                  last={at === cards.length - 1}
                  words={inkedIn(at <= top)}
                  picked={picks.get(card.id)?.choice ?? null}
                  takesFocus={at === top && top !== settled && keepFocus}
                  onPick={(side) => onPick(card.id, side)}
                />
              </Placed>
            ),
          )}
          {children}
        </div>
      </div>
    </>
  );
}

/** Words go at once, and come only when the sheet sliding off is out of their way, so it never crosses them. */
function inkedIn(shown: boolean): CSSProperties {
  return {
    opacity: shown ? 1 : 0,
    transition: shown
      ? `opacity ${DEAL.wordsInMs}ms ${DEAL.ease} ${DEAL.wordsDelayMs}ms`
      : `opacity ${DEAL.wordsOutMs}ms linear`,
  };
}

function Placed({
  at,
  place,
  reduce,
  layer,
  children,
}: {
  at: number;
  place: Place;
  reduce: boolean;
  layer: number;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const gone = place === "gone";
  // With reduced motion a card doesn't travel: the answered one fades where it is.
  useLayoutEffect(() => {
    if (reduce && gone) ref.current?.animate?.([{ opacity: 1 }, { opacity: 0 }], CROSSFADE_MS);
  }, [reduce, gone]);
  return (
    <div
      ref={ref}
      inert={place !== "top"}
      aria-hidden={place !== "top" || undefined}
      className="[grid-area:1/1]"
      style={
        {
          "--tilt": at % 2 === 0 ? "-0.6deg" : "0.5deg",
          zIndex: layer,
          transform: AT[reduce && gone ? "top" : place],
          transition: `transform ${DEAL.ms}ms ${DEAL.ease}`,
          opacity: reduce && gone ? 0 : undefined,
        } as CSSProperties
      }
    >
      {children}
    </div>
  );
}

/** A card still to come, as much of it as peeks out: its two stocks. */
function Sheet({ depth, stocks: [first, second] }: { depth: number; stocks: ReturnType<typeof stocksOf> }) {
  const side = `calc(1.25rem + ${depth * STEP}px)`;
  return (
    <div
      aria-hidden
      className="absolute bottom-0 top-0 flex overflow-hidden rounded-[0.5rem] soft-shadow"
      style={{ left: side, right: side, translate: `0 ${depth * DROP}px` }}
    >
      <span className={cn("flex-1", first)} />
      <span className={cn("flex-1", second)} />
    </div>
  );
}
