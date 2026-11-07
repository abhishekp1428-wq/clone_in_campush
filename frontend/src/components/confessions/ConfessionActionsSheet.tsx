import { Flag, Trash2 } from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import type { ConfessionReportReason } from "@/services";
import type { Confession } from "@/types";

const REPORT_REASONS: readonly { reason: ConfessionReportReason; label: string }[] = [
  { reason: "names_someone", label: "It names or describes someone" },
  { reason: "harassment", label: "It's harassment or hate" },
  { reason: "spam", label: "It's spam" },
  { reason: "other", label: "Something else" },
];

interface ConfessionActionsSheetProps {
  confession: Confession | null;
  onClose: () => void;
  onDelete: (confession: Confession) => void;
  onReport: (confession: Confession, reason: ConfessionReportReason) => void;
}

/** "···" on a confession: delete your own, or report someone else's. */
export function ConfessionActionsSheet({
  confession,
  onClose,
  onDelete,
  onReport,
}: ConfessionActionsSheetProps) {
  const mine = confession?.mine ?? false;
  return (
    <BottomSheet
      open={confession !== null}
      onClose={onClose}
      title={mine ? "Your confession" : "Report this confession"}
    >
      {confession && mine ? (
        <>
          <p className="text-sm text-muted-foreground">
            Deleting takes it off the wall for everyone. This can't be undone.
          </p>
          <button
            type="button"
            onClick={() => onDelete(confession)}
            className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-destructive text-sm font-semibold text-white tap"
          >
            <Trash2 className="h-4 w-4" aria-hidden /> Delete confession
          </button>
        </>
      ) : confession ? (
        <>
          <p className="text-sm text-muted-foreground">
            What's wrong with it? You won't see it again either way.
          </p>
          <ul className="mt-3 space-y-2">
            {REPORT_REASONS.map(({ reason, label }) => (
              <li key={reason}>
                <button
                  type="button"
                  onClick={() => onReport(confession, reason)}
                  className="flex min-h-12 w-full items-center gap-3 rounded-2xl bg-card px-4 text-left text-sm font-medium ring-1 ring-border transition-colors hover:bg-muted"
                >
                  <Flag className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                  {label}
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </BottomSheet>
  );
}
