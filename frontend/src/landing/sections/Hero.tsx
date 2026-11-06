import { motion } from "framer-motion";
import { ROUTES } from "@/app/routes";
import { cn } from "@/lib/utils";
import { CtaLink } from "../components/CtaLink";
import { GetTheApp } from "../components/GetTheApp";
import { Headline } from "../components/Headline";
import { Magnetic } from "../components/Magnetic";
import { CONTAINER, EASE, GRAIN, SURFACE, TYPE } from "../tokens";

/**
 * The opening: one statement at full width, and the way in. It shows no screens
 * and no people, because nobody on this page is real until they've joined.
 */
export function Hero() {
  const s = SURFACE.day;

  return (
    <section
      id="top"
      aria-labelledby="hero-title"
      className={cn(
        s.bg,
        "relative isolate overflow-hidden pb-20 sm:pb-28 lg:pb-32",
        // Clears the fixed nav, which is itself pushed down by the notch
        // on a phone: without the inset the heading starts under it.
        "pt-[calc(7rem+env(safe-area-inset-top))] sm:pt-[calc(9rem+env(safe-area-inset-top))]",
        "lg:pt-[calc(11rem+env(safe-area-inset-top))]",
      )}
    >
      {/* Late afternoon: warm light low on the left, and a whisper of paper
          grain. It fades out at the bottom so the hero melts into dusk. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 [mask-image:linear-gradient(to_bottom,black_58%,transparent)]"
      >
        <div className="glow absolute -top-56 left-[-14%] h-[52rem] w-[52rem] text-primary/[0.16]" />
        <div className="glow absolute -right-48 top-10 h-[44rem] w-[44rem] text-gold/[0.18]" />
        <div className="absolute inset-0 opacity-[0.08] mix-blend-multiply" style={{ backgroundImage: GRAIN }} />
      </div>

      <div className={CONTAINER}>
        <div className="mx-auto flex max-w-4xl flex-col items-center text-center">
          <Headline
            as="h1"
            id="hero-title"
            immediate
            delay={0.1}
            text="Meet someone from your campus worth knowing."
            className={cn(TYPE.hero, s.fg)}
          />

          <motion.p
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, ease: EASE, delay: 0.6 }}
            className={cn(TYPE.lead, s.muted, "mt-8 max-w-[44ch]")}
          >
            Everyone here studies where you study. You see what you already have in common before
            you decide — and when it's mutual, you get somewhere to go, not an empty chat.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, ease: EASE, delay: 0.75 }}
            className="mt-10 flex w-full flex-col items-stretch gap-3 sm:w-auto sm:flex-row sm:items-center sm:justify-center"
          >
            <Magnetic className="w-full sm:w-auto">
              <CtaLink to={ROUTES.signup} size="lg" className="w-full sm:w-auto">
                Join Campus Crush
              </CtaLink>
            </Magnetic>
            <CtaLink to="#how" tone="ghost" size="lg" arrow={false} className="w-full sm:w-auto">
              See how it works
            </CtaLink>
          </motion.div>

          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.8, delay: 0.95 }}
            className={cn(TYPE.meta, s.muted, "mt-7")}
          >
            Free to join with your college email. 18+.
          </motion.p>
          <GetTheApp center className="mt-3" />
        </div>
      </div>
    </section>
  );
}
