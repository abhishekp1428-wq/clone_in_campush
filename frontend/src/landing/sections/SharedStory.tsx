import { motion, type Variants } from "framer-motion";
import { MessageCircle } from "lucide-react";
import { intentLabel } from "@/lib/intent";
import { cn } from "@/lib/utils";
import type { IntentId } from "@/types";
import { Face } from "../components/Face";
import { SectionHeader } from "../components/SectionHeader";
import { PARTNER, SHARED, VIEWER } from "../data";
import { CONTAINER, EASE, SECTION_Y, SURFACE } from "../tokens";

interface Chip {
  label: string;
  shared: boolean;
}

interface Person {
  name: string;
  photo: string | undefined;
  program: string;
  year: string;
  interests: readonly string[];
  campusRhythm: readonly string[];
  firstHangout: readonly string[];
  intention: IntentId;
}

/** Everything someone brings, with what the other person also brings marked. */
function worldOf(person: Person): Chip[] {
  return [
    { label: person.program, shared: SHARED.sameProgram },
    { label: person.year, shared: SHARED.sameYear },
    ...person.interests.slice(0, 4).map((label) => ({ label, shared: SHARED.sharedInterests.includes(label) })),
    ...person.campusRhythm.slice(0, 1).map((label) => ({ label, shared: SHARED.sharedCampusRhythm.includes(label) })),
    ...person.firstHangout.slice(0, 1).map((label) => ({ label, shared: SHARED.sharedHangoutPreference.includes(label) })),
    { label: intentLabel(person.intention), shared: SHARED.sharedIntent },
  ];
}

const LINES = [
  "You already share a campus.",
  "Maybe an interest.",
  "Maybe a routine.",
  "Maybe a reason to talk.",
] as const;

// The whole beat is one timeline, driven from the parent's "apart" → "together".
const worldVariants = (side: -1 | 1): Variants => ({
  apart: { opacity: 0, x: side * 36 },
  together: { opacity: 1, x: 0, transition: { duration: 0.9, ease: EASE } },
});
const highlight: Variants = {
  apart: { opacity: 0 },
  together: { opacity: 1, transition: { duration: 0.5, delay: 1 } },
};
const centerItem = (i: number): Variants => ({
  apart: { opacity: 0, y: 12 },
  together: { opacity: 1, y: 0, transition: { duration: 0.6, ease: EASE, delay: 1.3 + i * 0.18 } },
});

function World({ person, side }: { person: Person; side: -1 | 1 }) {
  return (
    <motion.div
      variants={worldVariants(side)}
      className="rounded-[1.8rem] bg-card p-5 ring-1 ring-border card-shadow sm:p-6"
    >
      <div className="flex items-center gap-3">
        <Face src={person.photo} px={44} className="h-11 w-11 shrink-0 rounded-full" />
        <span className="font-display text-xl">{person.name}</span>
      </div>
      <ul className="mt-4 flex flex-wrap gap-1.5" aria-label={`${person.name}'s answers`}>
        {worldOf(person).map((chip) => (
          <li
            key={chip.label}
            className="relative overflow-hidden rounded-full bg-muted px-3 py-1.5 text-[0.78rem] font-medium text-foreground/75"
          >
            {chip.shared && (
              // The overlap lights up: an opacity fade, so it stays on the compositor.
              <motion.span variants={highlight} className="absolute inset-0 rounded-full gradient-rose-deep" aria-hidden />
            )}
            <span className={cn("relative", chip.shared && "text-white")}>
              {chip.label}
              {chip.shared && <span className="sr-only"> (shared)</span>}
            </span>
          </li>
        ))}
      </ul>
    </motion.div>
  );
}

/** "You don't start from zero": two worlds meet, and the overlap becomes the opener. */
export function SharedStory() {
  const viewer: Person = { ...VIEWER, photo: VIEWER.photo };
  const partner: Person = {
    ...PARTNER,
    intention: PARTNER.intention === "custom" ? VIEWER.intention : PARTNER.intention,
    photo: PARTNER.photos[0],
  };
  const shared = SHARED.signals.slice(0, 4);

  return (
    <section aria-labelledby="zero-title" className={cn(SURFACE.deep.bg, SECTION_Y, "relative")}>
      <div className={CONTAINER}>
        <SectionHeader
          surface="deep"
          title="You don't start from zero."
          titleId="zero-title"
          align="center"
        />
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

        <motion.div
          initial="apart"
          whileInView="together"
          // Stacked on a phone this block is tall; start as soon as its top shows.
          viewport={{ once: true, amount: 0.15 }}
          className="mt-12 grid items-center gap-5 sm:mt-16 sm:gap-6 lg:grid-cols-[1fr_minmax(15rem,17rem)_1fr] lg:gap-8"
        >
          <World person={viewer} side={-1} />

          <div className="order-last text-center lg:order-none">
            <ul className="space-y-2">
              {shared.map((signal, i) => (
                <motion.li
                  key={signal.kind}
                  variants={centerItem(i)}
                  className="rounded-full bg-foreground px-4 py-2 text-sm font-semibold text-background"
                >
                  {signal.short}
                </motion.li>
              ))}
            </ul>
            <motion.div variants={centerItem(shared.length + 1)} className="mt-5">
              <p className="font-display text-[1.35rem] leading-tight">That's your conversation starter.</p>
              <p className="mx-auto mt-3 inline-flex max-w-[16rem] items-start gap-2 rounded-2xl rounded-bl-md bg-primary/10 px-4 py-2.5 text-left text-sm text-foreground/85">
                <MessageCircle className="mt-0.5 h-4 w-4 shrink-0 text-primary-ink" aria-hidden />
                “Okay, best coffee on campus. Go.”
              </p>
            </motion.div>
          </div>

          <World person={partner} side={1} />
        </motion.div>
      </div>
    </section>
  );
}
