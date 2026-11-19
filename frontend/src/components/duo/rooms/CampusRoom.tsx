import { motion } from "framer-motion";
import { ChevronRight } from "lucide-react";
import { useRef } from "react";
import { ACTIVITIES } from "@/config/activities";
import { useSignedInUser } from "@/state/useApp";
import { ROOMS } from "@/config/rooms";
import { activityStatusLine } from "@/lib/duo";
import { SPRING } from "@/lib/motion";
import type { ActivityKind } from "@/types";
import { ActivityShell } from "../activities/ActivityShell";
import type { ActivityScreenProps } from "../activities/types";
import { ACTIVITY_ICONS } from "../icons";

/** The Campus Room: things only two people from the same campus would get. */
export function CampusRoom({
  duo,
  partner,
  presence,
  onClose,
  onOpenActivity,
}: ActivityScreenProps & { onOpenActivity: (kind: ActivityKind, from: HTMLElement | null) => void }) {
  const room = ROOMS.campus;
  // The pair's own campus (a Duo is always between two students of one college).
  const { college } = useSignedInUser();
  return (
    <ActivityShell
      title={room.title}
      room="campus"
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
        <p className="text-[0.75rem] font-semibold uppercase tracking-[0.18em] text-white/50">
          {college.name}
        </p>
        <h1 className="mt-1 font-display text-[1.9rem] leading-tight">{room.headline}</h1>
        <p className="mt-1.5 text-sm text-white/70">{room.description}</p>
      </motion.div>

      <ul className="mt-6 space-y-2.5">
        {room.activities.map((kind, i) => (
          <CampusRow
            key={kind}
            kind={kind}
            index={i}
            status={activityStatusLine(duo, kind, partner.name)}
            onOpen={onOpenActivity}
          />
        ))}
      </ul>
      <p className="mt-auto pt-6 text-center text-xs text-white/45">
        Only the two of you ever see these answers.
      </p>
    </ActivityShell>
  );
}

function CampusRow({
  kind,
  index,
  status,
  onOpen,
}: {
  kind: ActivityKind;
  index: number;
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
      transition={{ ...SPRING.card, delay: 0.05 + index * 0.07 }}
    >
      <motion.button
        ref={ref}
        type="button"
        whileTap={{ scale: 0.98 }}
        onClick={() => onOpen(kind, ref.current)}
        className="flex min-h-[5rem] w-full items-center gap-3.5 rounded-[1.4rem] bg-white/8 px-4 text-left ring-1 ring-white/10 transition-colors hover:bg-white/12"
      >
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/12">
          <Icon className="h-[1.25rem] w-[1.25rem]" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[1.02rem] font-semibold">{info.title}</span>
          <span className="block truncate text-xs text-white/70">{info.purpose}</span>
          <span className="mt-0.5 block truncate text-[0.77rem] text-white/45">{status}</span>
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-white/50" aria-hidden />
      </motion.button>
    </motion.li>
  );
}
