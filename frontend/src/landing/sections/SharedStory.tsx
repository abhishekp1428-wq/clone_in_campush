import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { SectionHeader } from "../components/SectionHeader";
import { CONTAINER, EASE, IN_VIEW, SECTION_Y, SURFACE } from "../tokens";

const LINES = [
  "You already share a campus.",
  "Maybe an interest.",
  "Maybe a routine.",
  "Maybe a reason to talk.",
] as const;

/** What Discover compares for you (lib/sharedContext.ts), in plain words. */
const OVERLAPS = [
  "Your program",
  "Your year",
  "Your interests",
  "Your campus rhythm",
  "Your idea of a first hangout",
  "What you're looking for",
] as const;

/** "You don't start from zero": what two students share becomes the opener. */
export function SharedStory() {
  return (
    <section aria-labelledby="zero-title" className={cn(SURFACE.deep.bg, SECTION_Y, "relative")}>
      <div className={CONTAINER}>
        <SectionHeader surface="deep" title="You don't start from zero." titleId="zero-title" align="center" />
        <motion.p
          className="mx-auto mt-6 max-w-md text-center text-lg leading-relaxed text-muted-foreground"
          initial="hidden"
          whileInView="shown"
          viewport={{ once: true, amount: 0.6 }}
        >
          {LINES.map((line, i) => (
            <motion.span
              key={line}
              className="block"
              variants={{
                hidden: { opacity: 0, y: 8 },
                shown: { opacity: 1, y: 0, transition: { duration: 0.6, ease: EASE, delay: 0.2 + i * 0.28 } },
              }}
            >
              {line}
            </motion.span>
          ))}
        </motion.p>

        <ul className="mx-auto mt-12 flex max-w-2xl flex-wrap justify-center gap-2.5 sm:mt-16">
          {OVERLAPS.map((overlap, i) => (
            <motion.li
              key={overlap}
              initial={{ opacity: 0, y: 12 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={IN_VIEW}
              transition={{ duration: 0.6, ease: EASE, delay: 0.1 + i * 0.07 }}
              className="rounded-full bg-foreground px-4 py-2 text-sm font-semibold text-background"
            >
              {overlap}
            </motion.li>
          ))}
        </ul>
        <p className="mt-8 text-center font-display text-[1.35rem] leading-tight">
          What overlaps is your conversation starter.
        </p>
      </div>
    </section>
  );
}
