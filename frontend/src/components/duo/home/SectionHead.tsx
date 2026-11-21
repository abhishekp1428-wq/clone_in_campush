import type { ReactNode, Ref } from "react";

/**
 * A small text action ("All 10 games", "Open chat"): set at its own size, with
 * a hit area grown to 44px by a pseudo-element so the line keeps its rhythm.
 */
export const TEXT_ACTION =
  "relative inline-flex items-center gap-1 whitespace-nowrap font-bold text-primary-ink after:absolute after:-inset-x-2 after:-inset-y-3 after:content-['']";

/**
 * A Duo home section's head: what it's for, in marigold, and maybe one way
 * further in. Given a ref, the heading can take focus (when what was focused
 * above it goes away).
 */
export function SectionHead({
  title,
  action,
  headingRef,
}: {
  title: string;
  action?: ReactNode;
  headingRef?: Ref<HTMLHeadingElement>;
}) {
  return (
    <div className="mx-5 mb-3 mt-[34px] flex items-baseline justify-between gap-2.5">
      <h2
        ref={headingRef}
        tabIndex={headingRef ? -1 : undefined}
        className="font-shout text-[1.7rem] leading-none text-gold-ink"
      >
        {title}
      </h2>
      {action}
    </div>
  );
}
