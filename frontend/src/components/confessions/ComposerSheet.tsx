import { EyeOff } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { CONFESSION_LIMITS, confessionProblem } from "@/lib/confessions";
import { cleanCustomAnswer } from "@/lib/customAnswers";
import { cn } from "@/lib/utils";

interface ComposerSheetProps {
  open: boolean;
  username: string;
  onClose: () => void;
  /** Resolves once it's on the wall. */
  onPost: (text: string) => Promise<void>;
}

/**
 * Writing a confession. It says up front what's shown (the handle) and what
 * isn't (the name), and holds anything that points at someone else.
 */
export function ComposerSheet({ open, username, onClose, onPost }: ComposerSheetProps) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [posting, setPosting] = useState(false);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const errorId = useId();
  const length = cleanCustomAnswer(text).length;
  const over = length > CONFESSION_LIMITS.max;

  // The sheet moves focus to itself as it opens; take it on to the field after.
  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => fieldRef.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, [open]);

  const close = () => {
    if (posting) return;
    setError("");
    onClose();
  };

  const post = async () => {
    const problem = confessionProblem(text);
    if (problem) {
      setError(problem);
      return;
    }
    setPosting(true);
    try {
      await onPost(cleanCustomAnswer(text));
      setText("");
      setError("");
      onClose();
    } finally {
      setPosting(false);
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={close}
      title="Confess something"
      footer={
        <button
          type="button"
          onClick={() => void post()}
          disabled={posting || length === 0}
          className="min-h-12 w-full rounded-full bg-foreground text-sm font-semibold text-background transition-opacity disabled:opacity-40 tap"
        >
          {posting ? "Posting…" : "Post"}
        </button>
      }
    >
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <EyeOff className="h-3.5 w-3.5 shrink-0 text-primary-ink" aria-hidden />
        <span>
          Posting as <span className="font-semibold text-foreground">@{username}</span> — your
          name stays hidden.
        </span>
      </p>
      <textarea
        ref={fieldRef}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          setError("");
        }}
        rows={5}
        placeholder="Something you've never said out loud…"
        aria-label="Your confession"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        className="mt-3 w-full resize-none rounded-2xl border border-border bg-card px-4 py-3.5 font-display text-[1.05rem] leading-snug outline-none transition-colors placeholder:font-sans placeholder:text-[0.95rem] placeholder:text-muted-foreground/70 focus:border-foreground"
      />
      <div className="mt-1.5 flex items-start justify-between gap-3">
        {error ? (
          <p id={errorId} role="alert" className="text-xs font-medium text-destructive">
            {error}
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">
            Be kind. Don't name, tag or describe anyone who hasn't said yes.
          </p>
        )}
        <span
          className={cn(
            "shrink-0 text-xs tabular-nums",
            over ? "font-semibold text-destructive" : "text-muted-foreground",
          )}
        >
          {length} / {CONFESSION_LIMITS.max}
        </span>
      </div>
    </BottomSheet>
  );
}
