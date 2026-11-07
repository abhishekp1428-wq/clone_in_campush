import { Ban, ChevronRight, Flag } from "lucide-react";
import { useEffect, useState } from "react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import type { ReportReason } from "@/services";
import { Confirm, ReportFlow } from "./SafetyFlows";

type Mode = "menu" | "report" | "block";

interface SafetySheetProps {
  open: boolean;
  name: string;
  onClose: () => void;
  /** Sends a report to the server. */
  onReport: (reason: ReportReason, detail: string) => Promise<void>;
  /** After a report was sent: the profile is hidden from discovery. */
  onReported: () => void;
  onBlocked: () => void;
}

/** Report or block someone from their profile. */
export function SafetySheet({
  open,
  name,
  onClose,
  onReport,
  onReported,
  onBlocked,
}: SafetySheetProps) {
  const [mode, setMode] = useState<Mode>("menu");
  useEffect(() => {
    if (open) setMode("menu");
  }, [open]);

  const title =
    mode === "report" ? `Report ${name}` : mode === "block" ? undefined : "Safety";

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={title}
      label={`Block ${name}`}
      hideClose={mode === "block"}
    >
      {mode === "menu" && (
        <ul className="space-y-2">
          <li>
            <button
              type="button"
              onClick={() => setMode("report")}
              className="flex min-h-14 w-full items-center gap-3 rounded-2xl bg-card px-4 text-left text-sm font-medium ring-1 ring-border transition hover:ring-foreground/25"
            >
              <Flag className="h-4 w-4 text-destructive" aria-hidden />
              <span className="flex-1">Report {name}</span>
              <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden />
            </button>
          </li>
          <li>
            <button
              type="button"
              onClick={() => setMode("block")}
              className="flex min-h-14 w-full items-center gap-3 rounded-2xl bg-card px-4 text-left text-sm font-medium ring-1 ring-border transition hover:ring-foreground/25"
            >
              <Ban className="h-4 w-4 text-muted-foreground" aria-hidden />
              <span className="flex-1">Block {name}</span>
              <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden />
            </button>
          </li>
        </ul>
      )}
      {mode === "report" && (
        <ReportFlow
          name={name}
          onSubmit={onReport}
          onBlock={() => setMode("block")}
          onDone={() => {
            onReported();
            onClose();
          }}
        />
      )}
      {mode === "block" && (
        <Confirm
          title={`Block ${name}?`}
          body={`${name} won't see you in Discover and you won't see them. If you've matched, your Duo is removed.`}
          confirmLabel={`Block ${name}`}
          cancelLabel="Cancel"
          onConfirm={() => {
            onBlocked();
            onClose();
          }}
          onCancel={() => setMode("menu")}
        />
      )}
    </BottomSheet>
  );
}
