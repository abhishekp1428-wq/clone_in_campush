import { useMotionValue, useReducedMotion, useScroll, useTransform } from "framer-motion";
import { useRef } from "react";
import { cn } from "@/lib/utils";
import { MutualHeart } from "../art/MutualHeart";
import { CONTAINER, FIELD, TYPE } from "../tokens";

/**
 * The moment the whole product turns on. The section is tall and its contents
 * stick, so scrolling is what brings the two together. With reduced motion it's
 * one screen, already together.
 */
export function Mutual() {
  const f = FIELD.rani;
  const reduce = useReducedMotion();
  const track = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: track, offset: ["start end", "end end"] });
  const met = useTransform(scrollYProgress, [0.32, 0.92], [0, 1], { clamp: true });
  const together = useMotionValue(1);

  return (
    <section
      ref={track}
      aria-labelledby="mutual-title"
      className={cn(f.bg, "relative", reduce ? "py-20" : "h-[200svh]")}
    >
      <div className={cn(!reduce && "sticky top-0 flex min-h-[100svh] items-center overflow-hidden pb-16 pt-[calc(4.5rem+env(safe-area-inset-top))]")}>
        <div className={cn(CONTAINER, "grid grid-cols-1 items-center gap-8 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-16")}>
          <div>
            <h2 id="mutual-title" className={cn(TYPE.hero, "leading-[1]")}>
              It's mutual.
            </h2>
            <p className={cn(TYPE.lead, "mt-4 max-w-[28em] font-medium sm:mt-6")}>
              Like someone and you land at the top of their Matches. If they like you back, that's
              it: the two of you have a Duo. Pass, and nobody's ever told.
            </p>
          </div>
          <MutualHeart progress={reduce ? together : met} className="mx-auto w-full max-w-[38rem]" />
        </div>
      </div>
    </section>
  );
}
