import { Ban, Bell, ChevronRight, Flag, HeartOff, UserRound } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Confirm, ReportFlow } from "@/components/safety/SafetyFlows";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { cn } from "@/lib/utils";
import type { ReportReason } from "@/services";

type Mode = "menu" | "report" | "block" | "unmatch";

interface DuoSettingsSheetProps {
  open: boolean;
  name: string;
  muted: boolean;
  onClose: () => void;
  onToggleMute: (muted: boolean) => void;
  onViewProfile: () => void;
  /** Sends a report about the partner to the server. */
  onReport: (reason: ReportReason, detail: string) => Promise<void>;
  onBlock: () => void;
  onUnmatch: () => void;
}

/** Mute · View profile · Report · Block · Unmatch, with confirmations for the last two. */
export function DuoSettingsSheet({
  open,
  name,
  muted,
  onClose,
  onToggleMute,
  onViewProfile,
  onReport,
  onBlock,
  onUnmatch,
}: DuoSettingsSheetProps) {
  const [mode, setMode] = useState<Mode>("menu");
  useEffect(() => {
    if (open) setMode("menu");
  }, [open]);

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={mode === "menu" ? "Your Duo" : mode === "report" ? `Report ${name}` : undefined}
      label={mode === "block" ? `Block ${name}` : `Unmatch ${name}`}
      hideClose={mode === "block" || mode === "unmatch"}
    >
      {mode === "menu" && (
        <div className="space-y-4">
          <div className="overflow-hidden rounded-2xl bg-card ring-1 ring-border">
            <label className="flex min-h-14 cursor-pointer items-center gap-3 px-4">
              <Bell className="h-4 w-4 text-muted-foreground" aria-hidden />
              <span className="flex-1 text-sm font-medium">Mute notifications</span>
              <Switch checked={muted} onChange={onToggleMute} label="Mute notifications" />
            </label>
            <Row icon={<UserRound className="h-4 w-4 text-muted-foreground" aria-hidden />} onClick={onViewProfile}>
              View {name}'s profile
            </Row>
          </div>
          <div className="overflow-hidden rounded-2xl bg-card ring-1 ring-border">
            <Row icon={<Flag className="h-4 w-4 text-muted-foreground" aria-hidden />} onClick={() => setMode("report")}>
              Report
            </Row>
            <Row icon={<Ban className="h-4 w-4 text-muted-foreground" aria-hidden />} onClick={() => setMode("block")}>
              Block
            </Row>
            <Row
              icon={<HeartOff className="h-4 w-4 text-rose-500" aria-hidden />}
              onClick={() => setMode("unmatch")}
              className="text-rose-600"
            >
              Unmatch
            </Row>
          </div>
          <p className="px-1 text-center text-[0.72rem] leading-relaxed text-muted-foreground">
            Everything in this Duo stays between you two. Every answer in an activity is {name}'s
            own. Room invitations, the music queue and the movie you're watching stay on this
            device for now; {name} doesn't see them yet.
          </p>
        </div>
      )}
      {mode === "report" && (
        <ReportFlow
          name={name}
          onSubmit={onReport}
          onBlock={() => setMode("block")}
          onDone={onClose}
        />
      )}
      {mode === "block" && (
        <Confirm
          title={`Block ${name}?`}
          body={`Your Duo will be removed and ${name} won't see you in Discover.`}
          confirmLabel={`Block ${name}`}
          cancelLabel="Cancel"
          onConfirm={onBlock}
          onCancel={() => setMode("menu")}
        />
      )}
      {mode === "unmatch" && (
        <Confirm
          title={`Unmatch ${name}?`}
          body="You'll both lose this Duo and its shared moments."
          confirmLabel="Unmatch"
          cancelLabel="Keep Duo"
          onConfirm={onUnmatch}
          onCancel={() => setMode("menu")}
        />
      )}
    </BottomSheet>
  );
}

function Row({
  icon,
  children,
  onClick,
  className,
}: {
  icon: ReactNode;
  children: ReactNode;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex min-h-14 w-full items-center gap-3 border-t border-border px-4 text-left text-sm font-medium transition first:border-t-0 hover:bg-muted/50",
        className,
      )}
    >
      {icon}
      <span className="flex-1">{children}</span>
      <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden />
    </button>
  );
}

function Switch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative h-7 w-12 shrink-0 rounded-full transition-colors",
        checked ? "bg-primary" : "bg-muted ring-1 ring-border",
      )}
    >
      <span
        className={cn(
          "absolute left-1 top-1 h-5 w-5 rounded-full bg-white shadow transition-transform duration-200",
          checked ? "translate-x-5" : "translate-x-0",
        )}
      />
    </button>
  );
}
