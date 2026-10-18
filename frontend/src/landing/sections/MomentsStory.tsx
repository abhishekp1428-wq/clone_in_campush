import { motion } from "framer-motion";
import { ROOM_ICONS, ROOM_TONES } from "@/components/duo/icons";
import { ROOMS } from "@/config/rooms";
import { cn } from "@/lib/utils";
import { SectionHeader } from "../components/SectionHeader";
import { MOMENTS, PARTNER, VIEWER } from "../data";
import { CONTAINER, EASE, IN_VIEW, SECTION_Y, SURFACE } from "../tokens";

/** One evening in a Duo, kept the way the app keeps it: in order, in words. */
export function MomentsStory() {
  return (
    <section aria-labelledby="moments-title" className={cn(SURFACE.night.bg, SECTION_Y, "relative")}>
      <div className={cn(CONTAINER, "grid items-center gap-12 sm:gap-14 lg:grid-cols-[0.9fr_1.1fr] lg:gap-20")}>
        <SectionHeader
          surface="night"
          title="Make little moments, not just messages."
          titleId="moments-title"
          lead="Every Duo keeps what you did together — in order, in plain words. No streaks, no scores. Just the evening you had."
        />

        <motion.div
          initial="off"
          whileInView="on"
          viewport={IN_VIEW}
          className="rounded-[2rem] bg-card p-5 ring-1 ring-border card-shadow sm:p-8"
        >
          {/* Title and byline share a row once there's room for both. */}
          <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
            <p className="font-display text-2xl">Your moments</p>
            <p className="text-xs text-muted-foreground">
              {PARTNER.name} &amp; {VIEWER.name} · Tonight
            </p>
          </div>
          <ol className="relative mt-7 space-y-6">
            {/* The thread draws itself down the evening. */}
            <motion.span
              aria-hidden
              className="absolute bottom-3 left-[1.15rem] top-3 w-px origin-top bg-gradient-to-b from-primary/50 via-primary/25 to-transparent"
              variants={{ off: { scaleY: 0 }, on: { scaleY: 1, transition: { duration: 1.4, ease: EASE, delay: 0.2 } } }}
            />
            {MOMENTS.map((moment, i) => {
              const Icon = ROOM_ICONS[moment.room];
              return (
                <motion.li
                  key={moment.time}
                  className="relative flex gap-4"
                  variants={{
                    off: { opacity: 0, x: 14 },
                    on: { opacity: 1, x: 0, transition: { duration: 0.65, ease: EASE, delay: 0.35 + i * 0.22 } },
                  }}
                >
                  <span
                    className={cn(
                      "relative z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ring-4 ring-card",
                      ROOM_TONES[moment.room].chip,
                    )}
                  >
                    <Icon className="h-4 w-4" aria-hidden />
                  </span>
                  <span className="pt-0.5">
                    <span className="block text-xs text-muted-foreground">
                      <time className="tabular-nums">{moment.time}</time> · {ROOMS[moment.room].title}
                    </span>
                    <span className="mt-0.5 block font-display text-[1.15rem] leading-snug">{moment.text}</span>
                  </span>
                </motion.li>
              );
            })}
          </ol>
        </motion.div>
      </div>
    </section>
  );
}
