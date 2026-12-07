import { Ban, Bell, ChevronRight, Flag, HeartOff, Moon, PenLine, Trophy, UserRound } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Confirm, ReportFlow } from "@/components/safety/SafetyFlows";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { afterDarkLine } from "@/lib/duo";
import { cn } from "@/lib/utils";
import type { ReportReason } from "@/services";
import type { AfterDark, DuoNaming } from "@/types";
import { NameEditor } from "./DuoNaming";

type Mode = "menu" | "name" | "report" | "block" | "unmatch";

interface DuoSettingsSheetProps {
  open: boolean;
  name: string;
  muted: boolean;
  /** Both After dark switches; the viewer changes only their own. */
  afterDark: AfterDark;
  /** The Duo's name and both leaderboard switches; the viewer changes only their own. */
  naming: DuoNaming;
  onProposeName: (name: string) => Promise<void>;
  onAnswerName: (accept: boolean) => Promise<void>;
  onSetBoard: (change: { hidden?: boolean; showName?: boolean }) => void;
  onClose: () => void;
  onToggleMute: (muted: boolean) => void;
  onToggleAfterDark: (on: boolean) => void;
  onViewProfile: () => void;
  /** Sends a report about the partner to the server. */
  onReport: (reason: ReportReason, detail: string) => Promise<void>;
  onBlock: () => void;
  onUnmatch: () => void;
}

/** Mute · After dark · View profile · Duo name and board · Report · Block · Unmatch, with confirmations for the last two. */
export function DuoSettingsSheet({
  open,
  name,
  muted,
  afterDark,
  naming,
  onProposeName,
  onAnswerName,
  onSetBoard,
  onClose,
  onToggleMute,
  onToggleAfterDark,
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
      title={mode === "menu" ? "Your Duo" : mode === "name" ? "Your Duo's name" : mode === "report" ? `Report ${name}` : undefined}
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
            <label className="flex min-h-14 cursor-pointer items-start gap-3 border-t border-border px-4 py-3">
              <Moon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">After dark</span>
                <span className="mt-0.5 block text-[0.79rem] leading-snug text-muted-foreground">
                  {afterDarkLine(afterDark, name)}
                </span>
              </span>
              <Switch checked={afterDark.mine} onChange={onToggleAfterDark} label="After dark" />
            </label>
            <Row icon={<UserRound className="h-4 w-4 text-muted-foreground" aria-hidden />} onClick={onViewProfile}>
              View {name}'s profile
            </Row>
          </div>
          <div className="overflow-hidden rounded-2xl bg-card ring-1 ring-border">
            <Row icon={<PenLine className="h-4 w-4 text-muted-foreground" aria-hidden />} onClick={() => setMode("name")}>
              {naming.name ? `Duo name: ${naming.name}` : "Name your Duo"}
              {naming.proposal && (
                <span className="block text-[0.79rem] font-normal text-muted-foreground">
                  {naming.proposal.by === "them" ? `${name} suggested ${naming.proposal.name}` : `Waiting for ${name} to accept ${naming.proposal.name}`}
                </span>
              )}
            </Row>
            <label className="flex min-h-14 cursor-pointer items-start gap-3 border-t border-border px-4 py-3">
              <Trophy className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">Show us on the campus board</span>
                <span className="mt-0.5 block text-[0.79rem] leading-snug text-muted-foreground">
                  {naming.board.hiddenTheirs
                    ? `${name} keeps your Duo off the board.`
                    : naming.name
                      ? "Under your Duo's name. Either of you can take it off."
                      : "Once your Duo has a name."}
                </span>
              </span>
              <Switch checked={!naming.board.hiddenMine} onChange={(on) => onSetBoard({ hidden: !on })} label="Show us on the campus board" />
            </label>
            <label className="flex min-h-14 cursor-pointer items-start gap-3 border-t border-border px-4 py-3">
              <UserRound className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">Show my name on the board</span>
                <span className="mt-0.5 block text-[0.79rem] leading-snug text-muted-foreground">
                  {naming.board.showNameMine && naming.board.showNameTheirs
                    ? "Both your first names show beside your Duo's name."
                    : `Names show only if you and ${name} both switch this on.`}
                </span>
              </span>
              <Switch checked={naming.board.showNameMine} onChange={(on) => onSetBoard({ showName: on })} label="Show my name on the board" />
            </label>
          </div>
          <div className="overflow-hidden rounded-2xl bg-card ring-1 ring-border">
            <Row icon={<Flag className="h-4 w-4 text-muted-foreground" aria-hidden />} onClick={() => setMode("report")}>
              Report
            </Row>
            <Row icon={<Ban className="h-4 w-4 text-muted-foreground" aria-hidden />} onClick={() => setMode("block")}>
              Block
            </Row>
            <Row
              icon={<HeartOff className="h-4 w-4 text-destructive" aria-hidden />}
              onClick={() => setMode("unmatch")}
              className="text-destructive"
            >
              Unmatch
            </Row>
          </div>
          <p className="px-1 text-center text-[0.79rem] leading-relaxed text-muted-foreground">
            Everything in this Duo stays between you two. Every message, answer, song and
            reaction from {name} is {name}'s own.
          </p>
        </div>
      )}
      {mode === "name" && (
        <NameEditor naming={naming} partnerName={name} onPropose={onProposeName} onAnswer={onAnswerName} />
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
          "absolute left-1 top-1 h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-200",
          checked ? "translate-x-5" : "translate-x-0",
        )}
      />
    </button>
  );
}
