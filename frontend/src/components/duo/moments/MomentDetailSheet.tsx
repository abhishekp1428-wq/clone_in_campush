import { ArrowRight } from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { formatShortDate } from "@/lib/date";
import { momentSource } from "@/lib/duo";
import { cn } from "@/lib/utils";
import type { SharedMoment } from "@/types";
import { MOMENT_ICONS, ROOM_TONES } from "../icons";

/** A moment, up close: when, what, and a way back into the room it came from. */
export function MomentDetailSheet({
  moment,
  onClose,
  onRevisit,
}: {
  moment: SharedMoment | null;
  onClose: () => void;
  onRevisit: (moment: SharedMoment) => void;
}) {
  const Icon = moment ? MOMENT_ICONS[moment.type] : null;
  return (
    <BottomSheet open={moment !== null} onClose={onClose} label="Shared moment">
      {moment && Icon && (
        <div className="text-center">
          <span
            className={cn(
              "mx-auto flex h-14 w-14 items-center justify-center rounded-2xl",
              ROOM_TONES[moment.room].chip,
            )}
          >
            <Icon className="h-6 w-6" aria-hidden />
          </span>
          <p className="mt-4 text-[0.68rem] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            {formatShortDate(moment.createdAt)} · {momentSource(moment)}
          </p>
          <h2 className="mx-auto mt-2 max-w-xs font-display text-[1.6rem] leading-snug">{moment.title}</h2>
          {moment.detail && (
            <p className="mx-auto mt-2 max-w-xs text-sm leading-relaxed text-muted-foreground">{moment.detail}</p>
          )}
          <button
            type="button"
            onClick={() => onRevisit(moment)}
            className="mx-auto mt-6 flex min-h-12 items-center gap-2 rounded-full bg-foreground px-6 text-sm font-semibold text-background tap"
          >
            Do it again <ArrowRight className="h-4 w-4" aria-hidden />
          </button>
        </div>
      )}
    </BottomSheet>
  );
}
