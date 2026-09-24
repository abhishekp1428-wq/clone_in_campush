import { motion } from "framer-motion";
import { Heart } from "lucide-react";
import { Face } from "../components/Face";
import { PARTNER, SHARED_COUNT, SHARED_SHORT, VIEWER } from "../data";
import { EASE, SPRINGS } from "../tokens";

/** The Match Moment: two photos meet, the shared things surface, a Duo opens. */
export function MatchScreen() {
  return (
    <div className="relative flex h-full flex-col items-center justify-center overflow-hidden gradient-duo px-8 text-center text-white">
      <span className="glow pointer-events-none absolute -top-24 left-1/2 h-80 w-80 -translate-x-1/2 text-primary/50" aria-hidden />
      <div className="relative h-40 w-64">
        <motion.div
          className="absolute left-4 top-2 h-36 w-36 overflow-hidden rounded-full ring-4 ring-white/90"
          initial={{ x: -70, rotate: -14, opacity: 0 }}
          animate={{ x: 0, rotate: -6, opacity: 1 }}
          transition={{ ...SPRINGS.soft, delay: 0.1 }}
        >
          <Face src={VIEWER.photo} px={144} className="h-full w-full" />
        </motion.div>
        <motion.div
          className="absolute right-4 top-2 h-36 w-36 overflow-hidden rounded-full ring-4 ring-white/90"
          initial={{ x: 70, rotate: 14, opacity: 0 }}
          animate={{ x: 0, rotate: 6, opacity: 1 }}
          transition={{ ...SPRINGS.soft, delay: 0.1 }}
        >
          {/* Card-sized, so it's the photo the Discover scene already fetched. */}
          <Face src={PARTNER.photos[0]} px={144} className="h-full w-full" />
        </motion.div>
        <motion.span
          className="absolute bottom-0 left-1/2 flex h-14 w-14 -translate-x-1/2 items-center justify-center rounded-full bg-white text-primary shadow-xl"
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ ...SPRINGS.snappy, delay: 0.55 }}
        >
          <Heart className="h-7 w-7 fill-current" />
        </motion.span>
      </div>
      <motion.p
        className="mt-10 font-display text-[2.9rem] leading-none"
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, ease: EASE, delay: 0.7 }}
      >
        You matched.
      </motion.p>
      <motion.p
        className="mt-3 text-[0.95rem] text-white/75"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.6, delay: 1 }}
      >
        {SHARED_COUNT} things you already have in common
      </motion.p>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        {SHARED_SHORT.slice(0, 3).map((line, i) => (
          <motion.span
            key={line}
            className="rounded-full bg-white/15 px-3 py-1.5 text-[0.8rem] font-medium"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: EASE, delay: 1.15 + i * 0.12 }}
          >
            {line}
          </motion.span>
        ))}
      </div>
      <motion.span
        className="mt-9 flex min-h-12 w-full items-center justify-center rounded-full bg-white text-sm font-semibold text-foreground"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: EASE, delay: 1.5 }}
      >
        Start your Duo →
      </motion.span>
      <span className="mt-3 text-sm text-white/70">Keep discovering</span>
    </div>
  );
}
