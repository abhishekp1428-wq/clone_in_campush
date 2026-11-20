import { AnimatePresence, motion } from "framer-motion";
import { Check, Plus } from "lucide-react";
import { useId, useRef, useState, type FocusEvent, type KeyboardEvent } from "react";
import { cleanCustomAnswer } from "@/lib/customAnswers";
import { SPRING } from "@/lib/motion";
import { cn } from "@/lib/utils";

/** Shortest typed answer accepted, in characters. */
const MIN_LENGTH = 2;

type AddOwnSize = "md" | "sm";

const BUTTON_SIZES: Record<AddOwnSize, string> = {
  md: "px-4 py-2.5 text-sm",
  sm: "px-3 py-1.5 text-[0.8rem]",
};

interface AddOwnProps {
  /** Text on the collapsed button, e.g. "Add your own". */
  label: string;
  /** Accessible name of the text field, e.g. "Your own interest". */
  fieldLabel: string;
  placeholder: string;
  maxLength: number;
  /**
   * Called with the tidied answer. Return a message to keep the field open and
   * show it (for example, a repeat of another answer); return null once used.
   */
  onAdd: (value: string) => string | null;
  size?: AddOwnSize;
  /** Classes for the collapsed button, e.g. `w-full` in a grid or `rounded-2xl`. */
  buttonClassName?: string;
  /** Classes for the open field, e.g. `col-span-2` in a grid. Defaults to a full row. */
  fieldClassName?: string;
}

/**
 * "+ Add your own": a dashed option that opens into a text field, so students
 * can answer in their own words. Enter or ✓ adds, Escape cancels, and tapping
 * away keeps whatever was typed.
 */
export function AddOwn({
  label,
  fieldLabel,
  placeholder,
  maxLength,
  onAdd,
  size = "md",
  buttonClassName,
  fieldClassName = "basis-full",
}: AddOwnProps) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const errorId = useId();
  // The field keeps its old handlers while it animates out, and focus moving
  // elsewhere then "blurs" it again. A ref (current in every render's closures)
  // makes sure one answer is only added once.
  const accepting = useRef(false);

  const openField = () => {
    accepting.current = true;
    setOpen(true);
  };

  const close = () => {
    accepting.current = false;
    setOpen(false);
    setValue("");
    setError("");
  };

  const commit = () => {
    if (!accepting.current) return;
    const answer = cleanCustomAnswer(value);
    if (answer === "") {
      close();
      return;
    }
    if (answer.length < MIN_LENGTH) {
      setError("Add a little more.");
      return;
    }
    const problem = onAdd(answer);
    if (problem) {
      setError(problem);
      return;
    }
    close();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      commit();
    } else if (event.key === "Escape") {
      event.preventDefault();
      close();
    }
  };

  const onBlur = (event: FocusEvent<HTMLInputElement>) => {
    // Focus moving to the ✓ button isn't "tapping away".
    const next = event.relatedTarget;
    if (next instanceof Node && event.currentTarget.parentElement?.contains(next)) return;
    commit();
  };

  return (
    // popLayout mounts the field in the same commit as the tap, so phones open
    // the keyboard for it (iOS only does that for focus inside the gesture).
    <AnimatePresence mode="popLayout" initial={false}>
      {open ? (
        <motion.div
          key="field"
          className={fieldClassName}
          initial={{ opacity: 0, scale: 0.96, y: 6 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.15 } }}
          transition={SPRING.snap}
        >
          <div
            className={cn(
              "flex items-center gap-2 rounded-full border border-foreground bg-card pl-4 pr-1.5 shadow-[0_0_0_4px_hsl(var(--foreground)/0.06)]",
              size === "sm" ? "py-1" : "py-1.5",
            )}
          >
            <input
              autoFocus
              value={value}
              maxLength={maxLength}
              onChange={(event) => {
                setValue(event.target.value);
                setError("");
              }}
              onKeyDown={onKeyDown}
              onBlur={onBlur}
              placeholder={placeholder}
              aria-label={fieldLabel}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? errorId : undefined}
              enterKeyHint="done"
              autoComplete="off"
              className={cn(
                "min-w-0 flex-1 bg-transparent outline-hidden placeholder:text-muted-foreground/70",
                // 16px: iOS zooms into a focused field set any smaller.
                size === "sm" ? "py-1 text-base" : "py-1.5 text-base",
              )}
            />
            <button
              type="button"
              // Keep focus in the field, so the tap reaches this button intact.
              onPointerDown={(event) => event.preventDefault()}
              onClick={commit}
              aria-label={`Add ${fieldLabel.toLocaleLowerCase()}`}
              className={cn(
                "flex shrink-0 items-center justify-center rounded-full bg-foreground text-background tap",
                size === "sm" ? "h-8 w-8" : "h-9 w-9",
              )}
            >
              <Check className="h-4 w-4" aria-hidden />
            </button>
          </div>
          {error && (
            <p id={errorId} role="alert" className="mt-1.5 px-3 text-xs font-medium text-destructive">
              {error}
            </p>
          )}
        </motion.div>
      ) : (
        <motion.button
          key="button"
          type="button"
          onClick={openField}
          // Several of these can share a screen (a program's and a year's), so
          // the name says which. It starts with the visible label, as it must.
          aria-label={`${label} — ${fieldLabel.toLocaleLowerCase()}`}
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.12 } }}
          whileTap={{ scale: 0.95 }}
          transition={SPRING.snap}
          className={cn(
            "group inline-flex items-center justify-center gap-1.5 rounded-full border border-dashed border-foreground/30 bg-transparent font-medium text-foreground/70 transition-colors duration-200 hover:border-foreground/60 hover:text-foreground",
            BUTTON_SIZES[size],
            buttonClassName,
          )}
        >
          <Plus
            className="h-4 w-4 transition-transform duration-300 group-hover:rotate-90"
            aria-hidden
          />
          {label}
        </motion.button>
      )}
    </AnimatePresence>
  );
}
