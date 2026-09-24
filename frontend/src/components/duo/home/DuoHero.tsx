import { motion } from "framer-motion";
import { ChevronRight } from "lucide-react";
import { Photo } from "@/components/ui/Photo";
import { presenceLine } from "@/lib/duo";
import { SPRING } from "@/lib/motion";
import { sharedChips, type SharedSignal } from "@/lib/sharedContext";
import { cn } from "@/lib/utils";
import type { DuoParticipant, DuoPresence } from "@/types";
import { HERO_AVATAR_SIZE, HERO_LINE, HERO_TOP } from "../duoHeaderGeometry";

const PRESENCE_DOT: Readonly<Record<DuoPresence["state"], string>> = {
  online: "bg-emerald-500",
  in_activity: "bg-gold",
  away: "bg-muted-foreground/50",
  offline: "bg-muted-foreground/30",
};

interface DuoHeroProps {
  partner: DuoParticipant;
  me: DuoParticipant;
  signals: readonly SharedSignal[];
  presence: DuoPresence;
  /** The photos glided in from the Match Moment: don't animate them again. */
  arrived: boolean;
  onViewProfile: () => void;
}

/** "[Aarushi] ○────○ [Abhay]": who you're with, and why you're connected. */
export function DuoHero({ partner, me, signals, presence, arrived, onViewProfile }: DuoHeroProps) {
  const chips = sharedChips(signals, 4);
  const portrait = (person: DuoParticipant, side: -1 | 1) => (
    <motion.span
      className="relative block shrink-0 rounded-full"
      style={{ width: HERO_AVATAR_SIZE, height: HERO_AVATAR_SIZE }}
      initial={arrived ? false : { opacity: 0, x: side * -18, scale: 0.9 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      transition={{ ...SPRING.soft, delay: 0.05 }}
    >
      <Photo
        src={person.photo}
        alt={person.role === "them" ? person.name : "You"}
        frameClassName="h-full w-full rounded-full ring-[3px] ring-background shadow-[0_10px_30px_-10px_hsl(330_40%_30%/0.45)]"
      />
      {person.role === "them" && (
        <span
          className={cn(
            "absolute bottom-1 right-1 h-3.5 w-3.5 rounded-full ring-[3px] ring-background",
            PRESENCE_DOT[presence.state],
          )}
          aria-hidden
        />
      )}
    </motion.span>
  );

  return (
    <section className="flex flex-col items-center px-5 text-center" style={{ paddingTop: HERO_TOP }}>
      <div className="relative flex items-center">
        {portrait(partner, -1)}
        {/* The connection: a fine line with a slow glint travelling along it. */}
        <span className="relative block h-px overflow-hidden" style={{ width: HERO_LINE }} aria-hidden>
          <motion.span
            className="absolute inset-0 origin-left bg-gradient-to-r from-primary/50 via-gold/60 to-primary/50"
            initial={arrived ? false : { scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ duration: 0.6, delay: 0.25, ease: "easeOut" }}
          />
          <span className="duo-glint absolute inset-y-0 left-0 w-4 bg-white/90" />
        </span>
        {portrait(me, 1)}
      </div>

      <p className="mt-2.5 flex items-center gap-1.5 text-[0.72rem] text-muted-foreground" aria-live="polite">
        <span className={cn("h-1.5 w-1.5 rounded-full", PRESENCE_DOT[presence.state])} aria-hidden />
        {presenceLine(presence, partner.name)}
      </p>

      <p className="mt-4 text-[0.95rem] font-medium">
        {chips.length > 0
          ? "You have a few things in common."
          : `You and ${partner.name} are just getting to know each other.`}
      </p>
      {chips.length > 0 && (
        <ul className="mt-2.5 flex flex-wrap justify-center gap-1.5">
          {chips.map((chip, i) => (
            <motion.li
              key={chip}
              initial={arrived ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 + i * 0.06, duration: 0.35 }}
              className="rounded-full bg-gradient-to-br from-primary/12 to-gold/15 px-3 py-1.5 text-[0.78rem] font-medium text-foreground/85"
            >
              {chip}
            </motion.li>
          ))}
        </ul>
      )}
      <button
        type="button"
        onClick={onViewProfile}
        className="mt-2 inline-flex min-h-10 items-center gap-1 text-xs font-semibold text-primary-ink"
      >
        View {partner.name}'s profile <ChevronRight className="h-3.5 w-3.5" aria-hidden />
      </button>
    </section>
  );
}
