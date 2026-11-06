import { motion } from "framer-motion";
import { Lock, Sparkles, Users } from "lucide-react";
import { ROOM_ICONS, ROOM_TONES } from "@/components/duo/icons";
import { ROOMS } from "@/config/rooms";
import { cn } from "@/lib/utils";
import type { DuoRoomId } from "@/types";
import { SectionHeader } from "../components/SectionHeader";
import { ANCHOR, CONTAINER, EASE, GRAIN, IN_VIEW, SECTION_Y } from "../tokens";

const POINTS = [
  { icon: Lock, text: "Only the two of you are in it." },
  { icon: Users, text: "Rooms for music, films, games, questions and plans." },
  { icon: Sparkles, text: "What you do together is kept as a moment." },
] as const;

const ROOM_ORDER: readonly DuoRoomId[] = ["music", "movie", "games", "questions", "hangout", "campus"];

/** "hey" gets crossed out for something better: the whole idea of Duo in two messages. */
function BetterThanHey() {
  return (
    <motion.div
      initial="off"
      whileInView="on"
      viewport={IN_VIEW}
      className="mt-10 flex flex-col items-start gap-2.5"
      aria-label="Instead of “hey”: “Pick a song for me?”"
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
        Pick a song for me?
      </motion.span>
    </motion.div>
  );
}

export function DuoStory() {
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
        <div className="grid gap-12 sm:gap-16 lg:grid-cols-[1.05fr_0.95fr]">
          <SectionHeader
            surface="night"
            title="A match shouldn't end at ‘hey.’"
            titleId="duo-title"
            lead="Once you match, you get your own Duo — a private space to talk, listen, watch, play, and do something together."
          />
          <div>
            <ul className="space-y-3.5">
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
        </div>

        <div className="mt-20 max-w-2xl sm:mt-24 lg:mt-32">
          <h3 className="font-display text-[clamp(1.9rem,4.6vw,3rem)] leading-[1.05] tracking-[-0.02em]">
            Six rooms. One little ritual.
          </h3>
          <p className="mt-4 text-lg leading-relaxed text-white/70">
            Choose, lock in, 3·2·1, reveal. Every room works the same way — and anything worth
            keeping becomes a shared moment.
          </p>
        </div>

        <ul className="mt-10 grid gap-x-12 sm:grid-cols-2 lg:grid-cols-3">
          {ROOM_ORDER.map((id, i) => {
            const Icon = ROOM_ICONS[id];
            return (
              <motion.li
                key={id}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={IN_VIEW}
                transition={{ duration: 0.6, ease: EASE, delay: (i % 3) * 0.08 }}
                className="flex items-start gap-3.5 border-t border-white/15 py-5"
              >
                <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-full", ROOM_TONES[id].chip)}>
                  <Icon className="h-4 w-4" aria-hidden />
                </span>
                <span>
                  <span className="block font-display text-[1.2rem] leading-tight">{ROOMS[id].title}</span>
                  <span className="mt-1 block text-sm leading-relaxed text-white/65">{ROOMS[id].headline}</span>
                </span>
              </motion.li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
