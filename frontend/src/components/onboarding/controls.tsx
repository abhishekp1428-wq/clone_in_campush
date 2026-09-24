import { AnimatePresence, motion } from "framer-motion";
import { Check } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Rise } from "@/components/motion/Rise";
import { AddOwn } from "@/components/ui/AddOwn";
import { SelectionFill } from "@/components/ui/SelectionFill";
import { LIMITS, type CustomAnswerCopy } from "@/config/onboarding";
import { useCustomOptions } from "@/hooks/useCustomOptions";
import { EASE_OUT_QUINT } from "@/lib/motion";
import { cn } from "@/lib/utils";

interface ChoiceCardProps {
  label: string;
  sub?: ReactNode;
  selected: boolean;
  onClick: () => void;
  /**
   * How it's announced: a toggle (the default), one option of a radio group,
   * or a plain button (a card that opens something rather than choosing).
   */
  kind?: "toggle" | "radio" | "button";
  /** Tighter padding, for long lists of cards. */
  compact?: boolean;
  tabIndex?: number;
  ariaLabel?: string;
}

// Choice card: the fill grows in behind it and the check pops into place. The
// check sits in a fixed column, so it lines up whatever the text wraps to.
export function ChoiceCard({
  label,
  sub,
  selected,
  onClick,
  kind = "toggle",
  compact = false,
  tabIndex,
  ariaLabel,
}: ChoiceCardProps) {
  const state =
    kind === "radio"
      ? { role: "radio", "aria-checked": selected }
      : kind === "toggle"
        ? { "aria-pressed": selected }
        : {};
  return (
    <motion.button
      type="button"
      onClick={onClick}
      whileTap={{ scale: 0.98 }}
      tabIndex={tabIndex}
      aria-label={ariaLabel}
      {...state}
      className={cn(
        "relative isolate flex w-full items-center justify-between overflow-hidden rounded-2xl border bg-card text-left outline-none transition-[border-color,color] duration-200 focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        compact ? "px-4 py-3" : "p-4",
        selected
          ? "border-foreground text-background"
          : "border-border hover:border-foreground/30",
      )}
    >
      <SelectionFill selected={selected} />
      <span className="min-w-0">
        <span className="block text-[0.95rem] font-semibold">{label}</span>
        {sub && (
          <span
            className={cn(
              "mt-0.5 block text-xs leading-snug transition-colors duration-200",
              selected ? "text-background/70" : "text-muted-foreground",
            )}
          >
            {sub}
          </span>
        )}
      </span>
      <span
        className={cn(
          "ml-3 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-colors duration-200",
          selected ? "border-background bg-white text-foreground" : "border-border",
        )}
      >
        <AnimatePresence initial={false}>
          {selected && (
            <motion.span
              key="check"
              initial={{ scale: 0, rotate: -60 }}
              animate={{ scale: 1, rotate: 0 }}
              exit={{ scale: 0, transition: { duration: 0.12 } }}
              transition={{ type: "spring", stiffness: 520, damping: 28 }}
            >
              <Check className="h-3.5 w-3.5" />
            </motion.span>
          )}
        </AnimatePresence>
      </span>
    </motion.button>
  );
}

interface MultiChipProps {
  label: string;
  selected: boolean;
  onClick: () => void;
  className?: string;
}

// Multi-select chip: fills from its centre with a small pulse when chosen.
export function MultiChip({ label, selected, onClick, className }: MultiChipProps) {
  return (
    <motion.button
      type="button"
      onClick={onClick}
      whileTap={{ scale: 0.94 }}
      aria-pressed={selected}
      animate={selected ? { scale: [1, 1.06, 1] } : { scale: 1 }}
      transition={{ duration: 0.3, ease: EASE_OUT_QUINT }}
      className={cn(
        "relative isolate inline-flex items-center justify-center overflow-hidden rounded-full border bg-card px-4 py-2.5 text-sm font-medium transition-[border-color,color] duration-200",
        selected
          ? "border-foreground text-background"
          : "border-border text-foreground/75 hover:border-foreground/30",
        className,
      )}
    >
      <SelectionFill selected={selected} />
      {label}
    </motion.button>
  );
}

/** The small caps label above a group of answers inside a longer step. */
export function FieldLabel({ children, hint }: { children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-[0.66rem] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
        {children}
      </span>
      {hint && <span className="text-[0.7rem] text-muted-foreground">{hint}</span>}
    </div>
  );
}

interface SingleChoiceProps {
  options: readonly string[];
  /** The chosen answer, or "". */
  value: string;
  onChange: (value: string) => void;
  /** Given, the list ends with an "Add your own" field. */
  copy?: CustomAnswerCopy;
  /** Tapping the chosen answer clears it. On by default. */
  clearable?: boolean;
}

/** A two-column grid holding one answer (program, college). */
export function ChipGrid({
  options,
  value,
  onChange,
  copy,
  clearable = true,
}: SingleChoiceProps) {
  const list = useCustomOptions(options, value ? [value] : []);
  const [arrivalCount] = useState(list.options.length);

  return (
    <div className="grid grid-cols-2 gap-2.5">
      {list.options.map((option, i) => (
        <Rise key={option} index={i < arrivalCount ? i : 0} className="grid">
          <MultiChip
            label={option}
            selected={value === option}
            onClick={() => onChange(clearable && value === option ? "" : option)}
            className="py-3"
          />
        </Rise>
      ))}
      {copy && (
        <AddOwn
          label="Add your own"
          fieldLabel={copy.fieldLabel}
          placeholder={copy.placeholder}
          maxLength={LIMITS.customOption}
          buttonClassName="py-3"
          fieldClassName="col-span-2"
          onAdd={(answer) => {
            onChange(list.resolve(answer));
            return null;
          }}
        />
      )}
    </div>
  );
}

/** A wrapping row of pills holding one answer (year, semester, graduation year). */
export function ChipRow({
  options,
  value,
  onChange,
  copy,
  clearable = true,
  size = "md",
}: SingleChoiceProps & { size?: "md" | "sm" }) {
  const list = useCustomOptions(options, value ? [value] : []);
  const [arrivalCount] = useState(list.options.length);

  return (
    <div className="flex flex-wrap gap-2">
      {list.options.map((option, i) => (
        <Rise key={option} index={i < arrivalCount ? i : 0}>
          <MultiChip
            label={option}
            selected={value === option}
            onClick={() => onChange(clearable && value === option ? "" : option)}
            className={size === "sm" ? "px-3.5 py-2 text-[0.82rem]" : undefined}
          />
        </Rise>
      ))}
      {copy && (
        <AddOwn
          label="Add your own"
          fieldLabel={copy.fieldLabel}
          placeholder={copy.placeholder}
          maxLength={LIMITS.customOption}
          size={size === "sm" ? "sm" : "md"}
          onAdd={(answer) => {
            onChange(list.resolve(answer));
            return null;
          }}
        />
      )}
    </div>
  );
}
