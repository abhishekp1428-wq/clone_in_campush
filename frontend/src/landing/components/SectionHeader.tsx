import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { SURFACE, TYPE, type SurfaceName } from "../tokens";
import { Headline } from "./Headline";
import { Reveal } from "./Reveal";

interface SectionHeaderProps {
  /** Wrap words in *asterisks* for the italic accent. Use it rarely. */
  title: string;
  titleId: string;
  lead?: ReactNode;
  align?: "left" | "center";
  /** Where this section sits in the evening; decides its colours. */
  surface?: SurfaceName;
  className?: string;
}

/**
 * A section's opening: one big line, and at most one short paragraph.
 *
 * There is deliberately no eyebrow. Every section used to carry a tracked-out
 * label — "Discover", "Match", "Plans" — directly above a heading that said
 * the same thing in more words. It cost a line of vertical space each time and
 * carried no information the heading didn't. Where a small line genuinely has
 * something to say (a step's place in a sequence, a price's period), the
 * section writes it itself with `TYPE.meta`.
 */
export function SectionHeader({
  title,
  titleId,
  lead,
  align = "left",
  surface = "day",
  className,
}: SectionHeaderProps) {
  const center = align === "center";
  const s = SURFACE[surface];
  return (
    <div className={cn(center && "mx-auto text-center", className)}>
      <Headline
        id={titleId}
        text={title}
        className={cn(TYPE.h2, s.fg, "max-w-[14ch]", center && "mx-auto")}
        accentClassName={cn("italic", s.accent)}
      />
      {lead && (
        <Reveal delay={0.12}>
          <p className={cn(TYPE.lead, s.muted, "mt-6 max-w-[42ch]", center && "mx-auto")}>{lead}</p>
        </Reveal>
      )}
    </div>
  );
}
