import { motion, useReducedMotion } from "framer-motion";
import { Clock, Gamepad2, Heart, Plus } from "lucide-react";
import { lifestylePhoto } from "@/data/demoPhotos";
import { Face } from "../components/Face";
import { NEXT_IN_DECK, PARTNER, VIEWER } from "../data";
import { photoAt } from "../photos";
import { EASE, SPRINGS } from "../tokens";
import { MiniTabBar } from "./AppChrome";

const POSTER = NEXT_IN_DECK;
const SHOT = photoAt(lifestylePhoto("campus-golden-hour"), "card");

/**
 * The Campus tab: today's photos from everyone at the college. A heart blooms
 * on a double tap, and Play asks the poster to a quick game.
 */
export function CampusScreen() {
  const reduce = useReducedMotion();
  return (
    <div className="relative flex h-full flex-col overflow-hidden bg-background">
      <div className="flex items-center justify-between px-4 pt-5">
        <span className="font-display text-[1.45rem] leading-none">Campus</span>
        <span className="flex h-9 items-center gap-1 rounded-full bg-primary pl-2.5 pr-3 text-[0.72rem] font-semibold text-primary-foreground">
          <Plus className="h-4 w-4" strokeWidth={2.5} /> New post
        </span>
      </div>

      {/* Who posted today. */}
      <div className="mt-3 flex gap-3 px-4">
        {[VIEWER.photo, POSTER.photos[0], PARTNER.photos[0]].map((src, i) => (
          <span key={i} className="rounded-full bg-gradient-to-tr from-primary via-plum to-gold p-[2px]">
            <span className="block rounded-full bg-background p-[1.5px]">
              <Face src={src} px={40} className="h-10 w-10 rounded-full" />
            </span>
          </span>
        ))}
      </div>

      <div className="mx-3 mt-3 overflow-hidden rounded-[1.3rem] bg-card ring-1 ring-border">
        <div className="flex items-center gap-2.5 px-3 py-2.5">
          <Face src={POSTER.photos[0]} px={32} className="h-8 w-8 rounded-full" />
          <span className="min-w-0 flex-1">
            <span className="block text-[0.78rem] font-semibold leading-tight">{POSTER.name}</span>
            <span className="block text-[0.62rem] text-muted-foreground">
              {POSTER.program} · {POSTER.year}
            </span>
          </span>
          <span className="flex items-center gap-1 rounded-full bg-muted px-1.5 py-0.5 text-[0.58rem] text-muted-foreground">
            <Clock className="h-2.5 w-2.5" /> 21h left
          </span>
        </div>
        <div className="relative aspect-[4/5] bg-muted">
          <Face src={SHOT} px={320} className="h-full w-full" />
          <motion.span
            className="absolute inset-0 flex items-center justify-center"
            initial={{ opacity: 0, scale: 0.3 }}
            animate={reduce ? { opacity: 0 } : { opacity: [0, 1, 1, 0], scale: [0.3, 1.15, 1, 1.05] }}
            transition={{ duration: 1.1, delay: 0.9, repeat: Infinity, repeatDelay: 2.4, ease: EASE }}
            aria-hidden
          >
            <Heart className="h-16 w-16 fill-white text-white drop-shadow-lg" />
          </motion.span>
        </div>
        <div className="flex items-center gap-2 px-2.5 py-2">
          <Heart className="h-[1.1rem] w-[1.1rem] fill-primary text-primary" />
          <motion.span
            className="ml-auto flex items-center gap-1 rounded-full bg-foreground px-2.5 py-1.5 text-[0.66rem] font-semibold text-background"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...SPRINGS.soft, delay: 0.4 }}
          >
            <Gamepad2 className="h-3 w-3" /> Play with {POSTER.name}
          </motion.span>
        </div>
      </div>
      <MiniTabBar active="Campus" />
    </div>
  );
}
