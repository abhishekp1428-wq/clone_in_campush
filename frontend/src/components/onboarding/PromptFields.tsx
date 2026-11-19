import { AnimatePresence, motion } from "framer-motion";
import { useState } from "react";
import { Rise } from "@/components/motion/Rise";
import { AddOwn } from "@/components/ui/AddOwn";
import { SelectionFill } from "@/components/ui/SelectionFill";
import { CUSTOM_ANSWER_COPY, LIMITS, promptPlaceholder } from "@/config/onboarding";
import { useCustomOptions } from "@/hooks/useCustomOptions";
import { toPromptQuestion } from "@/lib/customAnswers";
import { EASE_OUT_QUINT } from "@/lib/motion";
import { cn } from "@/lib/utils";

interface PromptFieldsProps {
  prompts: readonly string[];
  /** The chosen prompt, or "" while none is chosen. */
  selected: string;
  answer: string;
  onSelect: (prompt: string) => void;
  onAnswer: (answer: string) => void;
  /** Rejects a written prompt with a reason (e.g. it repeats the other one), or returns null. */
  rejectWritten?: (prompt: string) => string | null;
  limit?: number;
}

// Choose a prompt — or write one — then answer it; the answer field reveals smoothly.
export function PromptFields({
  prompts,
  selected,
  answer,
  onSelect,
  onAnswer,
  rejectWritten,
  limit = LIMITS.promptAnswer,
}: PromptFieldsProps) {
  const list = useCustomOptions(prompts, selected ? [selected] : []);
  // Options present on arrival cascade in; one written later just pops in.
  const [arrivalCount] = useState(list.options.length);
  const copy = CUSTOM_ANSWER_COPY.prompt;

  return (
    <div className="mt-6">
      <div className="flex flex-wrap gap-2">
        {list.options.map((prompt, i) => (
          <Rise key={prompt} index={i < arrivalCount ? i : 0}>
            <button
              type="button"
              onClick={() => onSelect(prompt)}
              aria-pressed={selected === prompt}
              className={cn(
                "relative isolate overflow-hidden rounded-2xl border bg-card px-4 py-2.5 text-left text-sm font-medium transition-[border-color,color] duration-200 tap",
                selected === prompt
                  ? "border-foreground text-background"
                  : "border-border hover:border-foreground/30",
              )}
            >
              <SelectionFill selected={selected === prompt} />
              {prompt}
            </button>
          </Rise>
        ))}
        <AddOwn
          label="Write your own"
          fieldLabel={copy.fieldLabel}
          placeholder={copy.placeholder}
          maxLength={LIMITS.customPrompt}
          buttonClassName="rounded-2xl"
          onAdd={(value) => {
            const prompt = toPromptQuestion(value);
            const problem = rejectWritten?.(prompt) ?? null;
            if (problem) return problem;
            onSelect(list.resolve(prompt));
            return null;
          }}
        />
      </div>

      <AnimatePresence>
        {selected && (
          <motion.div
            key={selected}
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.3, ease: EASE_OUT_QUINT }}
            className="overflow-hidden"
          >
            <textarea
              autoFocus
              value={answer}
              onChange={(e) => onAnswer(e.target.value.slice(0, limit))}
              rows={3}
              aria-label={selected}
              placeholder={
                promptPlaceholder(selected) ?? "Say it like you'd say it out loud."
              }
              className="field-paper mt-4 w-full resize-none rounded-[0.9rem] border border-transparent px-4 py-3.5 text-[0.95rem] leading-relaxed outline-hidden transition-colors focus:border-foreground"
            />
            <p className="mt-1.5 text-right text-xs text-muted-foreground">
              {answer.length}/{limit}
            </p>
          </motion.div>
        )}
      </AnimatePresence>

      {!selected && (
        <p className="mt-3 text-xs text-muted-foreground">
          Pick one, then tell your version.
        </p>
      )}
    </div>
  );
}
