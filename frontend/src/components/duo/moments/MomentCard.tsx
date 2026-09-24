import { motion } from "framer-motion";
import { formatShortDate } from "@/lib/date";
import { momentSource } from "@/lib/duo";
import { cn } from "@/lib/utils";
import type { SharedMoment } from "@/types";
import { MOMENT_ICONS, ROOM_TONES } from "../icons";

/** One shared moment: date, a small icon, what happened. Quietly elegant. */
export function MomentCard({
  moment,
  isNew = false,
  onOpen,
}: {
  moment: SharedMoment;
  isNew?: boolean;
  onOpen?: (moment: SharedMoment) => void;
}) {
  const Icon = MOMENT_ICONS[moment.type];
  return (
    <motion.button
      type="button"
      onClick={() => onOpen?.(moment)}
      whileTap={{ scale: 0.98 }}
      className={cn(
        "relative flex w-full items-start gap-3 rounded-[1.25rem] bg-card/90 p-3.5 text-left ring-1 transition-[box-shadow] duration-300",
        isNew ? "ring-primary/35 shadow-[0_10px_30px_-16px_hsl(350_70%_50%/0.55)]" : "ring-border",
      )}
    >
      <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-full", ROOM_TONES[moment.room].chip)}>
        <Icon className="h-4 w-4" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 text-[0.64rem] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
          {formatShortDate(moment.createdAt)} · {momentSource(moment)}
          {isNew && (
            <span className="rounded-full bg-primary-strong px-1.5 py-px text-[0.56rem] tracking-wider text-primary-foreground">
              New
            </span>
          )}
        </span>
        <span className="mt-0.5 block text-[0.9rem] font-medium leading-snug">{moment.title}</span>
        {moment.detail && (
          <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">{moment.detail}</span>
        )}
      </span>
    </motion.button>
  );
}
