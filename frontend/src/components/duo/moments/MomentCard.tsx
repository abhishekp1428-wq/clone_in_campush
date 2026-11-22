import { motion } from "framer-motion";
import { formatShortDate } from "@/lib/date";
import { momentSource } from "@/lib/duo";
import { cn } from "@/lib/utils";
import type { SharedMoment } from "@/types";
import { MOMENT_ICONS } from "../icons";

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
        "stub relative flex w-full items-start gap-3 rounded-[0.9rem] px-5 py-3.5 text-left text-ink [--notch-y:50%]",
        isNew ? "bg-marigold" : "bg-paper",
      )}
    >
      {/* An icon, so 40px at any text size: large text's room goes to the words. */}
      <span className="flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-full bg-ink text-paper">
        <Icon className="h-[16px] w-[16px]" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 text-[0.85rem] font-semibold text-ink/75">
          {formatShortDate(moment.createdAt)} · {momentSource(moment)}
          {isNew && (
            <span className="rounded-full bg-ink px-2 py-px text-[0.75rem] text-paper">
              New
            </span>
          )}
        </span>
        <span className="font-title mt-0.5 block text-[min(1.15rem,26px)] leading-snug">{moment.title}</span>
        {moment.detail && (
          <span className="mt-0.5 block text-[0.95rem] leading-snug text-ink/80">{moment.detail}</span>
        )}
      </span>
    </motion.button>
  );
}
