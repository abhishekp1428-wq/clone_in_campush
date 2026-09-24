import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { TYPE } from "../tokens";
import { Headline } from "./Headline";
import { Reveal } from "./Reveal";

interface SectionHeaderProps {
  eyebrow: string;
  /** Wrap words in *asterisks* for the italic coral accent. */
  title: string;
  titleId: string;
  lead?: ReactNode;
  align?: "left" | "center";
  /** On the deep plum sections. */
  dark?: boolean;
  className?: string;
}

/** Every section opens the same way: a small label, a big line, one short paragraph. */
export function SectionHeader({
  eyebrow,
  title,
  titleId,
  lead,
  align = "left",
  dark = false,
  className,
}: SectionHeaderProps) {
  const center = align === "center";
  return (
    <div className={cn(center && "mx-auto text-center", "max-w-3xl", className)}>
      <Reveal y={12}>
        <p className={cn(TYPE.eyebrow, dark ? "text-[hsl(350_85%_78%)]" : "text-primary-ink")}>{eyebrow}</p>
      </Reveal>
      <Headline
        id={titleId}
        text={title}
        className={cn(TYPE.h2, "mt-4", dark && "text-white")}
        accentClassName={dark ? "italic text-[hsl(350_85%_78%)]" : "italic text-primary"}
      />
      {lead && (
        <Reveal delay={0.15}>
          <p
            className={cn(
              TYPE.lead,
              "mt-5 max-w-[38rem]",
              center && "mx-auto",
              dark ? "text-white/70" : "text-muted-foreground",
            )}
          >
            {lead}
          </p>
        </Reveal>
      )}
    </div>
  );
}
