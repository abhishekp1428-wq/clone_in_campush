import { motion } from "framer-motion";
import { BookHeart, Compass, Heart, MailCheck, PenLine, Users, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { SectionHeader } from "../components/SectionHeader";
import { ANCHOR, CONTAINER, EASE, IN_VIEW, SECTION_Y, SURFACE } from "../tokens";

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
    <section id="how" aria-labelledby="how-title" className={cn(SURFACE.dusk.bg, SECTION_Y, ANCHOR, "relative")}>
      <div className={CONTAINER}>
        <SectionHeader
          surface="dusk"
          align="center"
          title="From your campus to your Duo."
          titleId="how-title"
          lead="Six steps, and most of them are the fun part."
        />
        {/* These six really are a sequence, so they are set as one: a numbered
            run separated by hairlines, rather than six identical cards with the
            same shadow under each. It also reads denser, which is what the
            section needed — the cards left half of every cell empty. */}
        <ol className="mx-auto mt-14 grid max-w-5xl gap-x-16 sm:mt-16 lg:grid-cols-2">
          {STEPS.map(({ title, line, icon: Icon }, i) => (
            <motion.li
              key={title}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={IN_VIEW}
              transition={{ duration: 0.65, ease: EASE, delay: (i % 2) * 0.07 }}
              className="flex items-baseline gap-5 border-b border-[hsl(28_28%_85%)] py-6 sm:gap-7 sm:py-7"
            >
              <span
                aria-hidden
                className="w-10 shrink-0 font-display text-[1.9rem] leading-none tabular-nums text-primary/55 sm:w-12 sm:text-[2.3rem]"
              >
                {String(i + 1).padStart(2, "0")}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2.5">
                  <Icon className="h-[1.05rem] w-[1.05rem] shrink-0 text-primary-ink" aria-hidden />
                  <span className="font-display text-[1.25rem] leading-tight sm:text-[1.4rem]">{title}</span>
                </span>
                <span className="mt-1.5 block text-[0.95rem] leading-relaxed text-muted-foreground">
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
