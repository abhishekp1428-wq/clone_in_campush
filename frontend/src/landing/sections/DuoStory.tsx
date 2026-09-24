import { motion, useInView } from "framer-motion";
import { Lock, Sparkles, Users } from "lucide-react";
import { useRef } from "react";
import { cn } from "@/lib/utils";
import { PhoneFrame } from "../components/PhoneFrame";
import { SectionHeader } from "../components/SectionHeader";
import { PARTNER } from "../data";
import { DuoScreen } from "../screens/DuoScreen";
import { ANCHOR, CONTAINER, EASE, GRAIN, IN_VIEW, SECTION_Y } from "../tokens";
import { DuoRooms } from "./DuoRooms";

const POINTS = [
  { icon: Lock, text: "Only the two of you are in it." },
  { icon: Users, text: "Rooms for music, films, games, questions and plans." },
  { icon: Sparkles, text: "What you do together is kept as a moment." },
] as const;

/** "hey" gets crossed out for something better — the whole idea of Duo in two messages. */
function BetterThanHey() {
  return (
    <motion.div
      initial="off"
      whileInView="on"
      viewport={IN_VIEW}
      className="mt-10 flex flex-col items-start gap-2.5"
      aria-label={`Instead of “hey”: “${PARTNER.name}, pick a song for me?”`}
    >
      <span className="relative rounded-2xl rounded-bl-md bg-white/10 px-4 py-2 text-white/70">
        hey
        <motion.span
          aria-hidden
          className="absolute left-2 right-2 top-1/2 h-[2px] origin-left rounded bg-[hsl(350_85%_72%)]"
          variants={{ off: { scaleX: 0 }, on: { scaleX: 1, transition: { duration: 0.5, ease: EASE, delay: 0.6 } } }}
        />
      </span>
      <motion.span
        variants={{
          off: { opacity: 0, y: 10, scale: 0.96 },
          on: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.6, ease: EASE, delay: 1.05 } },
        }}
        className="rounded-2xl rounded-bl-md gradient-rose-deep px-4 py-2 font-medium text-white"
      >
        {PARTNER.name}, pick a song for me?
      </motion.span>
    </motion.div>
  );
}

export function DuoStory() {
  const phoneRef = useRef<HTMLDivElement>(null);
  // The Duo screen animates as it mounts, so mount it when it's seen.
  const phoneSeen = useInView(phoneRef, { once: true, amount: 0.3 });

  return (
    <section
      id="duo"
      aria-labelledby="duo-title"
      className={cn(SECTION_Y, ANCHOR, "relative isolate overflow-hidden gradient-activity text-white")}
    >
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="glow absolute -top-40 right-[-10%] h-[40rem] w-[40rem] text-primary/30" />
        <div className="glow absolute bottom-0 left-[-15%] h-[34rem] w-[34rem] text-gold/[0.12]" />
        <div className="absolute inset-0 opacity-25 mix-blend-soft-light" style={{ backgroundImage: GRAIN }} />
      </div>

      <div className={CONTAINER}>
        <div className="grid items-center gap-12 sm:gap-16 lg:grid-cols-[1.05fr_0.95fr]">
          <div>
            <SectionHeader
              dark
              eyebrow="Duo"
              title="A match shouldn't end at *‘hey.’*"
              titleId="duo-title"
              lead="Once you match, you get your own Duo — a private space to talk, listen, watch, play, and do something together."
            />
            <ul className="mt-8 space-y-3.5">
              {POINTS.map(({ icon: Icon, text }, i) => (
                <motion.li
                  key={text}
                  initial={{ opacity: 0, x: -12 }}
                  whileInView={{ opacity: 1, x: 0 }}
                  viewport={IN_VIEW}
                  transition={{ duration: 0.6, ease: EASE, delay: 0.2 + i * 0.1 }}
                  className="flex items-center gap-3 text-white/85"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10">
                    <Icon className="h-4 w-4" aria-hidden />
                  </span>
                  {text}
                </motion.li>
              ))}
            </ul>
            <BetterThanHey />
          </div>

          <div ref={phoneRef} className="mx-auto w-[min(74vw,18.5rem)] sm:w-[19.5rem]">
            <motion.div
              initial={{ opacity: 0, y: 40, rotate: 3 }}
              whileInView={{ opacity: 1, y: 0, rotate: 0 }}
              viewport={IN_VIEW}
              transition={{ duration: 1, ease: EASE }}
            >
              <PhoneFrame label={`A Duo on Campus Crush: ${PARTNER.name} and you, what you share, and rooms to go into together.`}>
                {phoneSeen ? <DuoScreen /> : <div className="duo-atmosphere h-full" />}
              </PhoneFrame>
            </motion.div>
          </div>
        </div>

        <div className="mt-20 max-w-2xl sm:mt-24 lg:mt-32">
          <h3 className="font-display text-[clamp(1.9rem,4.6vw,3rem)] leading-[1.05] tracking-[-0.02em]">
            Six rooms. <span className="italic text-[hsl(350_85%_78%)]">One little ritual.</span>
          </h3>
          <p className="mt-4 text-lg leading-relaxed text-white/70">
            Choose, lock in, 3·2·1, reveal. Every room works the same way — and anything worth
            keeping becomes a shared moment.
          </p>
        </div>
        <DuoRooms />
      </div>
    </section>
  );
}
