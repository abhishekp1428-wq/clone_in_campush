import { AnimatePresence, motion } from "framer-motion";
import { AtSign, Check, Loader2, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import {
  sanitizeUsername,
  USERNAME_LIMITS,
  usernameProblem,
} from "@/lib/username";
import { cn } from "@/lib/utils";
import { usernameService } from "@/services";

/** How long typing pauses before the handle is checked (ms). */
const CHECK_DEBOUNCE_MS = 350;

type Status = "idle" | "checking" | "available" | "taken";

interface UsernameFieldProps {
  value: string;
  /** The display name, used to suggest handles. */
  name: string;
  onChange: (value: string) => void;
  /**
   * Whether the handle still stands in the way of continuing — it's being
   * checked, or it's taken. The step's Continue button waits for this.
   */
  onBlockedChange: (blocked: boolean) => void;
}

/**
 * "@yourname": the handle other students find you by. It suggests free handles
 * from the name you gave, and says plainly whether the one you typed is free.
 * The check is a service call, so the UI never assumes it knows the answer.
 */
export function UsernameField({
  value,
  name,
  onChange,
  onBlockedChange,
}: UsernameFieldProps) {
  const [status, setStatus] = useState<Status>("idle");
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [focused, setFocused] = useState(false);
  const statusId = useId();
  // A handle carried in from a draft is the student's own choice: don't
  // overwrite it when they go back and change their name.
  const edited = useRef(value !== "");

  const problem = value === "" ? null : usernameProblem(value);
  const shape = problem === null && value !== "";

  // Suggest handles from the name, and fill the first free one in until the
  // student types their own.
  useEffect(() => {
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void usernameService.suggest(trimmed).then((ideas) => {
        if (cancelled) return;
        setSuggestions(ideas);
        const [first] = ideas;
        if (!edited.current && first) onChange(first);
      });
    }, CHECK_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [name, onChange]);

  // Is this one free? Asked after typing settles.
  useEffect(() => {
    if (!shape) {
      setStatus("idle");
      return;
    }
    setStatus("checking");
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void usernameService.check(value).then((availability) => {
        if (!cancelled) setStatus(availability);
      });
    }, CHECK_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [value, shape]);

  useEffect(() => {
    onBlockedChange(shape && status !== "available");
  }, [shape, status, onBlockedChange]);

  const pick = (handle: string) => {
    edited.current = true;
    onChange(handle);
  };

  const free = suggestions.filter((handle) => handle !== value).slice(0, 3);

  return (
    <div className="mt-5">
      <div
        className={cn(
          "field-paper flex items-center gap-1 rounded-[0.9rem] border-2 px-4 py-3.5 transition-colors duration-200",
          status === "taken" || problem
            ? "border-destructive"
            : focused || status === "available"
              ? "border-foreground"
              : "border-border",
        )}
      >
        <AtSign className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
        <input
          value={value}
          onChange={(event) => {
            edited.current = true;
            onChange(sanitizeUsername(event.target.value));
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder="username"
          aria-label="Username"
          aria-describedby={statusId}
          aria-invalid={status === "taken" || problem !== null ? true : undefined}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={USERNAME_LIMITS.max}
          className="min-w-0 flex-1 bg-transparent text-lg outline-hidden placeholder:text-muted-foreground/60"
        />
        <AnimatePresence mode="wait" initial={false}>
          {status === "checking" && (
            <motion.span
              key="checking"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="shrink-0 text-muted-foreground"
            >
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            </motion.span>
          )}
          {status === "available" && (
            <motion.span
              key="available"
              initial={{ scale: 0, rotate: -40 }}
              animate={{ scale: 1, rotate: 0 }}
              exit={{ scale: 0 }}
              transition={{ type: "spring", stiffness: 520, damping: 26 }}
              className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-success text-ink"
            >
              <Check className="h-3 w-3" aria-hidden />
            </motion.span>
          )}
          {status === "taken" && (
            <motion.span
              key="taken"
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0 }}
              transition={{ type: "spring", stiffness: 520, damping: 26 }}
              className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-destructive text-ink"
            >
              <X className="h-3 w-3" aria-hidden />
            </motion.span>
          )}
        </AnimatePresence>
      </div>

      <p
        id={statusId}
        role="status"
        aria-live="polite"
        className={cn(
          "mt-2 min-h-[1.1rem] text-xs font-medium",
          problem || status === "taken"
            ? "text-destructive"
            : status === "available"
              ? "text-success"
              : "text-muted-foreground",
        )}
      >
        {problem ??
          (status === "available"
            ? `@${value} is yours.`
            : status === "taken"
              ? `@${value} is taken.`
              : status === "checking"
                ? "Checking…"
                : "Letters, numbers, dots and underscores.")}
      </p>

      <AnimatePresence initial={false}>
        {free.length > 0 && (status === "taken" || value === "") && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.25 }}
            className="overflow-hidden"
          >
            <div className="flex flex-wrap items-center gap-2 pt-1.5">
              <span className="text-xs text-muted-foreground">Free right now:</span>
              {free.map((handle) => (
                <motion.button
                  key={handle}
                  type="button"
                  onClick={() => pick(handle)}
                  whileTap={{ scale: 0.94 }}
                  className="rounded-full border border-dashed border-foreground/30 px-3 py-1.5 text-xs font-medium text-foreground/80 transition-colors duration-200 hover:border-foreground/60 hover:text-foreground"
                >
                  @{handle}
                </motion.button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
