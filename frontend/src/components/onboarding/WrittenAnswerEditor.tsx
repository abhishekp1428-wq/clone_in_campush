import { motion, useReducedMotion } from "framer-motion";
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { cleanCustomAnswer } from "@/lib/customAnswers";
import { EASE_OUT_QUINT } from "@/lib/motion";
import { writtenAnswerProblem } from "@/lib/onboarding";
import { cn } from "@/lib/utils";

/** When the card scrolls itself into view after opening (ms), and again after the keyboard. */
const REVEAL_MS = 80;
const KEYBOARD_MS = 350;

interface WrittenAnswerEditorProps {
  title: string;
  support?: string;
  placeholder: string;
  /** Accessible name of the text field. */
  fieldLabel: string;
  /** Soft limit: the counter warns past it and Save explains. */
  max: number;
  /** What's saved already ("" for a new answer). */
  initial: string;
  onSave: (text: string) => void;
  /** Leaves the saved answer as it was. */
  onCancel: () => void;
  /** Given, a saved answer can be removed from here. */
  onRemove?: () => void;
}

/**
 * An answer in the student's own words, written in place: a card that opens
 * where the option was, with a counter, Save and Cancel. Nothing is kept until
 * Save, so Cancel always puts things back exactly as they were.
 */
export function WrittenAnswerEditor({
  title,
  support,
  placeholder,
  fieldLabel,
  max,
  initial,
  onSave,
  onCancel,
  onRemove,
}: WrittenAnswerEditorProps) {
  const [value, setValue] = useState(initial);
  const [error, setError] = useState("");
  const errorId = useId();
  const counterId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const length = cleanCustomAnswer(value).length;
  const over = length > max;

  // The whole card — Save included — has to clear the pinned Continue button
  // (its scroll margin is the footer's height), now and again once the
  // keyboard has opened and shrunk the page.
  const reveal = useCallback(() => {
    rootRef.current?.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
  }, [reduce]);
  useEffect(() => {
    const timer = window.setTimeout(reveal, REVEAL_MS);
    return () => window.clearTimeout(timer);
  }, [reveal]);

  const save = () => {
    const problem = writtenAnswerProblem(value, max);
    if (problem) {
      setError(problem);
      return;
    }
    onSave(cleanCustomAnswer(value));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      save();
    } else if (event.key === "Escape") {
      event.preventDefault();
      onCancel();
    }
  };

  return (
    <motion.div
      ref={rootRef}
      initial={{ opacity: 0, y: 6, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.14 } }}
      transition={{ duration: 0.22, ease: EASE_OUT_QUINT }}
      className="scroll-mb-36 scroll-mt-4 rounded-2xl border border-foreground bg-card p-4 shadow-[0_0_0_4px_hsl(var(--foreground)/0.06)]"
    >
      <p className="font-display text-[1.08rem] leading-tight">{title}</p>
      {support && <p className="mt-0.5 text-xs text-muted-foreground">{support}</p>}
      <textarea
        autoFocus
        rows={2}
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
          setError("");
        }}
        onKeyDown={onKeyDown}
        onFocus={() => window.setTimeout(reveal, KEYBOARD_MS)}
        placeholder={placeholder}
        aria-label={fieldLabel}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${errorId} ${counterId}` : counterId}
        enterKeyHint="done"
        className="mt-2.5 w-full resize-none bg-transparent text-base leading-relaxed outline-none placeholder:text-muted-foreground/70"
      />
      {error && (
        <p id={errorId} role="alert" className="mt-1 text-xs font-medium text-destructive">
          {error}
        </p>
      )}
      <div className="mt-2.5 flex items-center gap-2">
        <span
          id={counterId}
          className={cn(
            "mr-auto text-xs tabular-nums transition-colors",
            over ? "font-semibold text-destructive" : "text-muted-foreground",
          )}
        >
          {length} / {max}
        </span>
        {onRemove && (
          <button
            type="button"
            onClick={onRemove}
            className="min-h-9 rounded-full px-2.5 text-xs font-semibold text-muted-foreground transition-colors hover:text-destructive"
          >
            Remove
          </button>
        )}
        <button
          type="button"
          onClick={onCancel}
          className="min-h-9 rounded-full px-3.5 text-sm font-medium ring-1 ring-border transition-colors hover:bg-muted"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={save}
          className="min-h-9 rounded-full bg-foreground px-4 text-sm font-semibold text-background transition-opacity hover:opacity-90"
        >
          Save
        </button>
      </div>
    </motion.div>
  );
}
