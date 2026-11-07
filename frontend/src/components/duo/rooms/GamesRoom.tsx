import { motion } from "framer-motion";
import { ChevronRight } from "lucide-react";
import { useRef } from "react";
import { ACTIVITIES } from "@/config/activities";
import { ROOMS } from "@/config/rooms";
import { activityStatusLine, completedCount } from "@/lib/duo";
import { SPRING } from "@/lib/motion";
import { cn } from "@/lib/utils";
import type { ActivityKind } from "@/types";
import { ActivityShell } from "../activities/ActivityShell";
import type { ActivityScreenProps } from "../activities/types";
import { ACTIVITY_ICONS } from "../icons";

/** The Games Room: small social games, not an arcade. Pick one and play together. */
export function GamesRoom({
  duo,
  partner,
  presence,
  onClose,
  onOpenActivity,
}: ActivityScreenProps & { onOpenActivity: (kind: ActivityKind, from: HTMLElement | null) => void }) {
  const room = ROOMS.games;
  return (
    <ActivityShell
      title={room.title}
      room="games"
      exit="back"
      partner={{ person: partner, presence }}
      onClose={onClose}
    >
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="mt-5"
      >
        <h1 className="font-display text-[1.9rem] leading-tight">{room.headline}</h1>
        <p className="mt-1.5 text-sm text-white/70">{room.description}</p>
      </motion.div>

      <ul className="mt-6 space-y-2.5">
        {room.activities.map((kind, i) => (
          <GameRow
            key={kind}
            kind={kind}
            index={i}
            played={completedCount(duo, kind)}
            status={activityStatusLine(duo, kind, partner.name)}
            onOpen={onOpenActivity}
          />
        ))}
      </ul>
      <p className="mt-auto pt-6 text-center text-xs text-white/45">
        Nothing to win. Just a way to find out what they're like.
      </p>
    </ActivityShell>
  );
}

function GameRow({
  kind,
  index,
  played,
  status,
  onOpen,
}: {
  kind: ActivityKind;
  index: number;
  played: number;
  status: string;
  onOpen: (kind: ActivityKind, from: HTMLElement | null) => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const info = ACTIVITIES[kind];
  const Icon = ACTIVITY_ICONS[kind];
  return (
    <motion.li
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...SPRING.card, delay: 0.05 + index * 0.06 }}
    >
      <motion.button
        ref={ref}
        type="button"
        whileTap={{ scale: 0.98 }}
        onClick={() => onOpen(kind, ref.current)}
        className="flex min-h-[4.5rem] w-full items-center gap-3.5 rounded-[1.4rem] bg-white/8 px-4 text-left ring-1 ring-white/10 transition-colors hover:bg-white/12"
      >
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/12">
          <Icon className="h-[1.2rem] w-[1.2rem]" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[1rem] font-semibold">{info.title}</span>
          <span className={cn("block truncate text-xs", played > 0 ? "text-white/55" : "text-white/70")}>
            {info.purpose}
          </span>
          <span className="mt-0.5 block truncate text-[0.77rem] text-white/45">{status}</span>
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-white/50" aria-hidden />
      </motion.button>
    </motion.li>
  );
}
