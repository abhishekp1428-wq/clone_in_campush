import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import { ROOM_ORDER, ROOMS } from "@/config/rooms";
import { useScrollLock } from "@/hooks/useScrollLock";
import { EASE_OUT_QUINT, SPRING } from "@/lib/motion";
import { ROOM_ICONS } from "../icons";

/**
 * The first Duo, once: "Welcome to your Duo." Three lines and a way in, no
 * tutorial. Sits over the Duo home, which is already there underneath.
 */
export function WelcomeIntro({ open, onStart }: { open: boolean; onStart: () => void }) {
  return <AnimatePresence>{open && <Intro onStart={onStart} />}</AnimatePresence>;
}

function Intro({ onStart }: { onStart: () => void }) {
  useScrollLock(true);
  return (
    <motion.div
      className="fixed inset-0 z-40 flex items-end justify-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="duo-welcome-title"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.25 } }}
    >
      <button
        type="button"
        onClick={onStart}
        aria-label="Close"
        className="absolute inset-0 bg-foreground/35"
      />
      <motion.section
        className="gradient-duo relative m-3 w-full max-w-md overflow-hidden rounded-[1.9rem] p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-white shadow-2xl"
        initial={{ y: 60, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 40, opacity: 0 }}
        transition={{ ...SPRING.sheet, delay: 0.1 }}
      >
        <span className="glow pointer-events-none absolute -right-16 -top-24 h-64 w-64 text-primary/45" aria-hidden />
        <p className="relative text-[0.68rem] font-semibold uppercase tracking-[0.2em] text-white/60">
          Your Duo
        </p>
        <h2 id="duo-welcome-title" className="relative mt-2 font-display text-[2rem] leading-tight">
          Welcome to your Duo.
        </h2>
        <p className="relative mt-2 text-[0.95rem] leading-relaxed text-white/80">
          Talk, play, listen, watch, or make a plan together.
        </p>
        <ul className="relative mt-5 flex justify-between gap-2" aria-hidden>
          {ROOM_ORDER.map((room, i) => {
            const Icon = ROOM_ICONS[room];
            return (
              <motion.li
                key={room}
                className="flex flex-1 flex-col items-center gap-1.5"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.3 + i * 0.06, duration: 0.4, ease: EASE_OUT_QUINT }}
              >
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/12 ring-1 ring-white/10">
                  <Icon className="h-[1.15rem] w-[1.15rem]" />
                </span>
                <span className="text-[0.62rem] font-medium text-white/65">{ROOMS[room].category}</span>
              </motion.li>
            );
          })}
        </ul>
        <button
          type="button"
          onClick={onStart}
          autoFocus
          className="relative mt-6 flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-white text-[0.95rem] font-semibold text-foreground tap"
        >
          Let's start <ArrowRight className="h-4 w-4" aria-hidden />
        </button>
      </motion.section>
    </motion.div>
  );
}
