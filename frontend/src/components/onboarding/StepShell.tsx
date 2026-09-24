import { ArrowLeft, ArrowRight } from "lucide-react";
import { useState, type ReactNode } from "react";
import { TOTAL_STEPS } from "@/config/onboarding";
import { cn } from "@/lib/utils";

interface StepShellProps {
  /** Zero-based index of the current question. */
  step: number;
  /** >= 0 when arriving from the previous question, < 0 when coming back. */
  direction?: number;
  onBack: () => void;
  children: ReactNode;
  footer?: ReactNode;
}

// Shared scaffold for every onboarding question: back, segmented progress, counter,
// scrollable content, and a pinned Continue button.
export function StepShell({
  step,
  direction = 1,
  onBack,
  children,
  footer,
}: StepShellProps) {
  return (
    <div className="flex min-h-app flex-col">
      <div className="flex items-center gap-3 px-5 pt-[max(1.25rem,env(safe-area-inset-top))]">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-card ring-1 ring-border tap"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <div
          className="flex flex-1 items-center gap-[3px]"
          role="progressbar"
          aria-label={`Onboarding progress — question ${step + 1} of ${TOTAL_STEPS}`}
          aria-valuenow={step + 1}
          aria-valuemin={1}
          aria-valuemax={TOTAL_STEPS}
        >
          {Array.from({ length: TOTAL_STEPS }, (_, i) => (
            <span key={i} className="h-1 flex-1 overflow-hidden rounded-full bg-muted">
              <span
                className={cn(
                  "block h-full w-full origin-left rounded-full bg-foreground",
                  // The segment just reached fills in; going back, the one just left empties.
                  i === step && direction >= 0 && "animate-fill-x",
                  i === step + 1 && direction < 0 && "animate-unfill-x",
                  i > step && !(i === step + 1 && direction < 0) && "scale-x-0",
                )}
              />
            </span>
          ))}
        </div>
        <span className="shrink-0 text-xs font-medium tabular-nums text-muted-foreground">
          {step + 1}/{TOTAL_STEPS}
        </span>
      </div>
      <div className="flex flex-1 flex-col px-6 py-6">{children}</div>
      {footer && (
        // Sticky so a long step (college & course, photos) keeps Continue in
        // reach; on a short one it sits exactly where it always did.
        <div className="sticky bottom-0 bg-gradient-to-t from-background via-background to-transparent px-6 pb-[max(2rem,env(safe-area-inset-bottom))] pt-4">
          {footer}
        </div>
      )}
    </div>
  );
}

interface ContinueButtonProps {
  disabled?: boolean;
  onClick: () => void;
  label?: string;
}

export function ContinueButton({
  disabled = false,
  onClick,
  label = "Continue",
}: ContinueButtonProps) {
  // Becoming available plays one light sweep, so the student notices they can go on.
  const [wasDisabled, setWasDisabled] = useState(disabled);
  const [sheen, setSheen] = useState(0);
  if (wasDisabled !== disabled) {
    setWasDisabled(disabled);
    if (!disabled) setSheen((n) => n + 1);
  }

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "group relative flex w-full items-center justify-center gap-2 overflow-hidden rounded-full py-4 text-sm font-semibold transition-all duration-200 tap",
        disabled
          ? "bg-muted text-muted-foreground"
          : "bg-foreground text-background hover:bg-foreground/90 active:scale-[0.98]",
      )}
    >
      {sheen > 0 && !disabled && (
        <span
          key={sheen}
          aria-hidden
          className="pointer-events-none absolute inset-y-0 left-0 w-1/4 animate-sheen bg-gradient-to-r from-transparent via-white/30 to-transparent"
        />
      )}
      {label}
      <ArrowRight
        className={cn(
          "h-4 w-4 transition-transform duration-300",
          !disabled && "group-hover:translate-x-0.5",
        )}
      />
    </button>
  );
}
