import { motion } from "framer-motion";
import { BookHeart, Compass, Heart, MailCheck, PenLine, Users, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { SectionHeader } from "../components/SectionHeader";
import { ANCHOR, CONTAINER, EASE, IN_VIEW, SECTION_Y } from "../tokens";

const STEPS: readonly { title: string; line: string; icon: LucideIcon }[] = [
  { title: "Verify your campus", line: "Sign up with your college email.", icon: MailCheck },
  { title: "Build your profile", line: "Photos, prompts and your campus rhythm — in your own words.", icon: PenLine },
  { title: "Discover", line: "One person at a time, with a real reason to say hi.", icon: Compass },
  { title: "Match", line: "When the interest goes both ways.", icon: Heart },
  { title: "Start your Duo", line: "Your own private space, the moment you match.", icon: Users },
  { title: "Make a moment", line: "Swap songs, play, plan a first hangout.", icon: BookHeart },
];

export function HowItWorks() {
  return (
    <section id="how" aria-labelledby="how-title" className={cn(SECTION_Y, ANCHOR, "relative bg-card/70")}>
      <div className={CONTAINER}>
        <SectionHeader
          align="center"
          eyebrow="How it works"
          title="From your campus to *your Duo.*"
          titleId="how-title"
          lead="Six steps, and most of them are the fun part."
        />
        {/* Phones: a compact list, icon beside the words. Wider: cards with a
            big ghost number. */}
        <ol className="mt-12 grid gap-3 sm:mt-14 sm:grid-cols-2 sm:gap-4 lg:mt-16 lg:grid-cols-3">
          {STEPS.map(({ title, line, icon: Icon }, i) => (
            <motion.li
              key={title}
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={IN_VIEW}
              transition={{ duration: 0.7, ease: EASE, delay: (i % 3) * 0.08 }}
              className="group relative flex items-start gap-4 overflow-hidden rounded-[1.4rem] bg-background p-5 ring-1 ring-border transition-[box-shadow] duration-300 hover:shadow-[0_18px_40px_-20px_hsl(280_22%_13%/0.25)] sm:block sm:rounded-[1.6rem] sm:p-7"
            >
              <span
                aria-hidden
                className="absolute right-5 top-4 hidden font-display text-[4.6rem] leading-none text-foreground/[0.06] transition-colors duration-300 group-hover:text-primary/15 sm:block"
              >
                {String(i + 1).padStart(2, "0")}
              </span>
              <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary-ink">
                <Icon className="h-5 w-5" aria-hidden />
              </span>
              <span className="relative block min-w-0 sm:mt-6">
                <span className="block text-xs font-semibold tabular-nums text-muted-foreground">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <span className="mt-0.5 block font-display text-[1.3rem] leading-tight sm:mt-1 sm:text-[1.45rem]">
                  {title}
                </span>
                <span className="mt-1 block text-[0.93rem] leading-relaxed text-muted-foreground sm:mt-2 sm:text-[0.95rem]">
                  {line}
                </span>
              </span>
            </motion.li>
          ))}
        </ol>
      </div>
    </section>
  );
}
