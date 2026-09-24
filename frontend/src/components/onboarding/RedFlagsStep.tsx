import { AnimatePresence, motion } from "framer-motion";
import { Lock, Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { Rise } from "@/components/motion/Rise";
import { CUSTOM_RED_FLAG_COPY, LIMITS, RED_FLAG_LIMITS, RED_FLAGS } from "@/config/onboarding";
import { useTimeouts } from "@/hooks/useTimeouts";
import { redFlagCount } from "@/lib/onboarding";
import type { OnboardingData, RedFlagId } from "@/types";
import { ChoiceCard } from "./controls";
import { WrittenAnswerEditor } from "./WrittenAnswerEditor";

/** How long "Pick up to 5." stays before the count comes back (ms). */
const LIMIT_HINT_MS = 2200;

interface RedFlagsStepProps {
  data: OnboardingData;
  onPatch: (patch: Partial<OnboardingData>) => void;
  labelledBy: string;
}

/**
 * "What's a red flag for you?" — behaviours that don't work for someone, 1 to
 * 5 of them, one of which can be in their own words. Private: kept on their
 * profile for later, never shown to anyone, so the step says so.
 */
export function RedFlagsStep({ data, onPatch, labelledBy }: RedFlagsStepProps) {
  const [editing, setEditing] = useState(false);
  const [hint, setHint] = useState("");
  const later = useTimeouts();
  const custom = data.customRedFlag.trim();
  const count = redFlagCount(data.redFlags, data.customRedFlag);
  const full = count >= RED_FLAG_LIMITS.max;

  const showLimit = () => {
    setHint(`Pick up to ${RED_FLAG_LIMITS.max}.`);
    later(() => setHint(""), LIMIT_HINT_MS);
  };

  const toggle = (id: RedFlagId) => {
    if (data.redFlags.includes(id)) {
      onPatch({ redFlags: data.redFlags.filter((flag) => flag !== id) });
    } else if (full) {
      showLimit();
    } else {
      onPatch({ redFlags: [...data.redFlags, id] });
    }
  };

  return (
    <>
      <div role="group" aria-labelledby={labelledBy} className="mt-5 space-y-2">
        {RED_FLAGS.map((flag, i) => (
          <Rise key={flag.id} index={i}>
            <ChoiceCard
              compact
              label={flag.label}
              sub={flag.sub}
              selected={data.redFlags.includes(flag.id)}
              onClick={() => toggle(flag.id)}
            />
          </Rise>
        ))}

        <Rise index={RED_FLAGS.length}>
          <AnimatePresence mode="wait" initial={false}>
            {editing ? (
              <WrittenAnswerEditor
                key="editor"
                title={CUSTOM_RED_FLAG_COPY.title}
                support={CUSTOM_RED_FLAG_COPY.support}
                placeholder={CUSTOM_RED_FLAG_COPY.placeholder}
                fieldLabel="A red flag, in your own words"
                max={LIMITS.customRedFlag}
                initial={data.customRedFlag}
                onSave={(text) => {
                  onPatch({ customRedFlag: text });
                  setEditing(false);
                }}
                onCancel={() => setEditing(false)}
                onRemove={
                  custom
                    ? () => {
                        onPatch({ customRedFlag: "" });
                        setEditing(false);
                      }
                    : undefined
                }
              />
            ) : custom ? (
              <motion.div key="chosen" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <ChoiceCard
                  kind="button"
                  compact
                  label={CUSTOM_RED_FLAG_COPY.chosenTitle}
                  ariaLabel={`Your own red flag: ${custom}. Edit`}
                  sub={
                    <>
                      <span className="block">“{custom}”</span>
                      <span className="mt-1 inline-flex items-center gap-1 font-semibold">
                        <Pencil className="h-3 w-3" aria-hidden /> Tap to edit
                      </span>
                    </>
                  }
                  selected
                  onClick={() => setEditing(true)}
                />
              </motion.div>
            ) : (
              <motion.button
                key="trigger"
                type="button"
                onClick={() => (full ? showLimit() : setEditing(true))}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                whileTap={{ scale: 0.98 }}
                className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-foreground/30 px-4 py-3.5 text-sm font-medium text-foreground/70 transition-colors duration-200 hover:border-foreground/60 hover:text-foreground"
              >
                <Plus className="h-4 w-4" aria-hidden />
                {CUSTOM_RED_FLAG_COPY.trigger}
              </motion.button>
            )}
          </AnimatePresence>
        </Rise>
      </div>

      <div className="mt-4 flex min-h-[1.2rem] items-center justify-between gap-3">
        <p
          aria-live="polite"
          className={hint ? "text-xs font-medium text-destructive" : "text-xs text-muted-foreground"}
        >
          {hint || `${count} selected`}
        </p>
        <p className="inline-flex items-center gap-1 text-xs text-muted-foreground">
          <Lock className="h-3 w-3" aria-hidden /> Only you see these
        </p>
      </div>
    </>
  );
}
