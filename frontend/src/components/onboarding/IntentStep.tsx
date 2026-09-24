import { AnimatePresence, motion } from "framer-motion";
import { Pencil, Plus } from "lucide-react";
import { useState, type KeyboardEvent } from "react";
import { Rise } from "@/components/motion/Rise";
import { CUSTOM_INTENT_COPY, INTENTS, LIMITS } from "@/config/onboarding";
import type { OnboardingData } from "@/types";
import { ChoiceCard } from "./controls";
import { WrittenAnswerEditor } from "./WrittenAnswerEditor";

interface IntentStepProps {
  data: OnboardingData;
  onPatch: (patch: Partial<OnboardingData>) => void;
  /** The step's heading, which names the radio group. */
  labelledBy: string;
}

const ARROWS: Readonly<Record<string, number>> = {
  ArrowDown: 1,
  ArrowRight: 1,
  ArrowUp: -1,
  ArrowLeft: -1,
};

/**
 * "What brings you here?" — one answer, as a radio group: arrow keys move and
 * choose, like any set of radio buttons. The last option is their own words,
 * written in place; once saved it's an option like the rest.
 */
export function IntentStep({ data, onPatch, labelledBy }: IntentStepProps) {
  const [editing, setEditing] = useState(false);
  const custom = data.customIntention.trim();
  const noneChosen = data.intention === "";

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const delta = ARROWS[event.key];
    if (delta === undefined) return;
    const radios = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')];
    const index = radios.findIndex((radio) => radio === document.activeElement);
    if (index === -1) return;
    event.preventDefault();
    const next = radios[(index + delta + radios.length) % radios.length];
    next?.focus();
    next?.click();
  };

  return (
    <>
      <div
        role="radiogroup"
        aria-labelledby={labelledBy}
        onKeyDown={onKeyDown}
        className="mt-5 space-y-2"
      >
        {INTENTS.map((intent, i) => {
          const selected = data.intention === intent.id;
          return (
            <Rise key={intent.id} index={i}>
              <ChoiceCard
                kind="radio"
                compact
                label={intent.label}
                sub={intent.sub}
                selected={selected}
                // One tab stop for the group: the chosen option, else the first.
                tabIndex={selected || (noneChosen && i === 0) ? 0 : -1}
                onClick={() => onPatch({ intention: intent.id })}
              />
            </Rise>
          );
        })}

        <Rise index={INTENTS.length}>
          <AnimatePresence mode="wait" initial={false}>
            {editing ? (
              <WrittenAnswerEditor
                key="editor"
                title={CUSTOM_INTENT_COPY.title}
                placeholder={CUSTOM_INTENT_COPY.placeholder}
                fieldLabel="What brings you here, in your own words"
                max={LIMITS.customIntent}
                initial={data.customIntention}
                onSave={(text) => {
                  onPatch({ intention: "custom", customIntention: text });
                  setEditing(false);
                }}
                onCancel={() => setEditing(false)}
                onRemove={
                  custom
                    ? () => {
                        onPatch({
                          customIntention: "",
                          intention: data.intention === "custom" ? "" : data.intention,
                        });
                        setEditing(false);
                      }
                    : undefined
                }
              />
            ) : custom ? (
              <motion.div key="chosen" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <ChoiceCard
                  kind="radio"
                  compact
                  label={CUSTOM_INTENT_COPY.chosenTitle}
                  sub={
                    <>
                      <span className="block">“{custom}”</span>
                      {data.intention === "custom" && (
                        <span className="mt-1 inline-flex items-center gap-1 font-semibold">
                          <Pencil className="h-3 w-3" aria-hidden /> Tap to edit
                        </span>
                      )}
                    </>
                  }
                  selected={data.intention === "custom"}
                  tabIndex={data.intention === "custom" ? 0 : -1}
                  // Chosen already: a tap opens it to edit. Otherwise it chooses it.
                  onClick={() =>
                    data.intention === "custom"
                      ? setEditing(true)
                      : onPatch({ intention: "custom" })
                  }
                />
              </motion.div>
            ) : (
              <motion.button
                key="trigger"
                type="button"
                onClick={() => setEditing(true)}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                whileTap={{ scale: 0.98 }}
                className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-foreground/30 px-4 py-3.5 text-sm font-medium text-foreground/70 transition-colors duration-200 hover:border-foreground/60 hover:text-foreground"
              >
                <Plus className="h-4 w-4" aria-hidden />
                {CUSTOM_INTENT_COPY.trigger}
              </motion.button>
            )}
          </AnimatePresence>
        </Rise>
      </div>
      <p className="mt-4 text-xs text-muted-foreground">
        This helps people understand what you're here for.
      </p>
    </>
  );
}
