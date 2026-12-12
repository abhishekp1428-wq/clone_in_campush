import { AnimatePresence, motion } from "framer-motion";
import { Eye, Loader2 } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { Rise } from "@/components/motion/Rise";
import { AddOwn } from "@/components/ui/AddOwn";
import { FieldProblem } from "@/components/ui/FieldProblem";
import {
  CUSTOM_ANSWER_COPY,
  IDENTITIES,
  isMultiSelectStep,
  LIMITS,
  MULTI_SELECT_STEPS,
  PHOTO_LIMITS,
  PROMPT_SET_1,
  type MultiSelectStepKey,
} from "@/config/onboarding";
import { useCustomOptions } from "@/hooks/useCustomOptions";
import { type FieldProblems, MIN_AGE, sanitizeDisplayName } from "@/lib/onboarding";
import type {
  OnboardingData,
  OnboardingMultiSelectField,
  OnboardingPromptField,
  OnboardingStep,
  ProfilePreviewModel,
  Prompt,
} from "@/types";
import { BasedStep } from "./BasedStep";
import { ChoiceCard, MultiChip } from "./controls";
import { DobFields } from "./DobFields";
import { IntentStep } from "./IntentStep";
import { PhotoGrid } from "./PhotoGrid";
import { ProfilePreview } from "./ProfilePreview";
import { PromptFields } from "./PromptFields";
import { RedFlagsStep } from "./RedFlagsStep";
import { StudyStep } from "./StudyStep";
import { UsernameField } from "./UsernameField";

interface QuestionStepProps {
  step: OnboardingStep;
  data: OnboardingData;
  age: number | null;
  /** Shown instead of the selection count after a multi-select limit is hit. */
  limitHint: string;
  /** What the server refused, by field: said under that field. */
  problems: FieldProblems;
  preview: ProfilePreviewModel;
  /**
   * Set while an answer needs something the step can't settle on its own — a
   * username being checked, or one that's taken. Continue waits for it.
   */
  onBlockedChange: (blocked: boolean) => void;
  onPatch: (patch: Partial<OnboardingData>) => void;
  onToggle: (field: OnboardingMultiSelectField, value: string, max: number) => void;
  onSetPrompt: (field: OnboardingPromptField, prompt: Prompt) => void;
  /** Preview step: open the edit sheet. */
  onEdit: () => void;
  /** Preview step: save the profile. */
  onConfirm: () => void;
  /** Preview step: the profile is being saved. */
  confirming?: boolean;
}

/** The body of one onboarding question (title, support line and answer controls). */
export function QuestionStep({ step, ...props }: QuestionStepProps) {
  const titleId = useId();
  return (
    <div className="flex flex-1 flex-col">
      <h1 id={titleId} className="font-display text-3xl leading-tight">
        {step.title}
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">{step.support}</p>
      <StepAnswer step={step} titleId={titleId} {...props} />
    </div>
  );
}

function StepAnswer({
  step,
  titleId,
  data,
  age,
  limitHint,
  problems,
  preview,
  onBlockedChange,
  onPatch,
  onToggle,
  onSetPrompt,
  onEdit,
  onConfirm,
  confirming = false,
}: QuestionStepProps & { titleId: string }): ReactNode {
  const key = step.key;

  if (isMultiSelectStep(key)) {
    return (
      <MultiSelectAnswer
        stepKey={key}
        data={data}
        limitHint={limitHint}
        problem={problems[MULTI_SELECT_STEPS[key].field]}
        onToggle={onToggle}
      />
    );
  }

  switch (key) {
    case "name":
      return (
        <>
          <input
            autoFocus
            value={data.name}
            onChange={(e) =>
              onPatch({ name: sanitizeDisplayName(e.target.value) })
            }
            placeholder="Your name"
            aria-label="Your name"
            className="mt-7 w-full field-paper rounded-[0.9rem] border border-transparent px-4 py-4 text-lg outline-hidden transition focus:border-foreground"
          />
          <FieldProblem problem={problems.name} />
          <UsernameField
            value={data.username}
            name={data.name}
            onChange={(username) => onPatch({ username })}
            onBlockedChange={onBlockedChange}
          />
          <FieldProblem problem={problems.username} />
          <p className="mt-4 flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
            <Eye className="mt-px h-3.5 w-3.5 shrink-0 text-primary-ink" />
            Both are visible on your profile, and you can change them later.
          </p>
        </>
      );

    case "dob": {
      const complete =
        data.dobDay.length === 2 &&
        data.dobMonth.length === 2 &&
        data.dobYear.length === 4;
      return (
        <>
          <DobFields
            value={{ day: data.dobDay, month: data.dobMonth, year: data.dobYear }}
            onChange={(v) =>
              onPatch({ dobDay: v.day, dobMonth: v.month, dobYear: v.year })
            }
          />
          {age !== null && age >= MIN_AGE && (
            <p className="mt-4 text-sm text-success">
              You're {age} — your profile will show your age, not your birthday.
            </p>
          )}
          {age !== null && age < MIN_AGE && (
            <p className="mt-4 text-sm text-destructive">
              Campus Crush is currently for students aged 18 and over.
            </p>
          )}
          {complete && age === null && (
            <p className="mt-4 text-sm text-destructive">Enter a valid date.</p>
          )}
        </>
      );
    }

    case "gender":
      return (
        <>
          <div className="mt-6 space-y-3">
            {IDENTITIES.map((option, i) => (
              <Rise key={option.value} index={i}>
                <ChoiceCard
                  label={option.label}
                  selected={data.gender === option.value}
                  onClick={() => onPatch({ gender: option.value })}
                />
              </Rise>
            ))}
          </div>
          <AnimatePresence>
            {data.gender === "self-describe" && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.25 }}
                className="overflow-hidden"
              >
                <input
                  autoFocus
                  value={data.selfDescription}
                  onChange={(e) =>
                    onPatch({
                      selfDescription: e.target.value.slice(0, LIMITS.selfDescription),
                    })
                  }
                  placeholder="Describe your identity"
                  aria-label="Describe your identity"
                  className="mt-3 w-full field-paper rounded-[0.9rem] border border-transparent px-4 py-3.5 text-[0.95rem] outline-hidden transition focus:border-foreground"
                />
              </motion.div>
            )}
          </AnimatePresence>
        </>
      );

    case "study":
      return <StudyStep data={data} onPatch={onPatch} />;

    case "based":
      return <BasedStep data={data} problems={problems} onPatch={onPatch} />;

    case "intention":
      return (
        <>
          <IntentStep data={data} onPatch={onPatch} labelledBy={titleId} />
          {data.intention === "custom" && <FieldProblem problem={problems.customIntention} />}
        </>
      );

    case "redFlags":
      return <RedFlagsStep data={data} onPatch={onPatch} labelledBy={titleId} />;

    case "prompt1": {
      const current = data.prompt1;
      return (
        <>
          <PromptFields
            prompts={PROMPT_SET_1}
            selected={current.q}
            answer={current.a}
            onSelect={(q) =>
              onSetPrompt("prompt1", { q, a: q === current.q ? current.a : "" })
            }
            onAnswer={(a) => onSetPrompt("prompt1", { ...current, a })}
          />
          <FieldProblem problem={problems["prompts.0"]} />
        </>
      );
    }

    case "photos":
      return (
        <>
          <PhotoGrid
            photos={data.photos}
            onChange={(photos) => onPatch({ photos })}
            // A photo still uploading holds Continue until it's in.
            onBusyChange={onBlockedChange}
          />
          <p className="mt-3 text-xs text-muted-foreground">
            {data.photos.length < PHOTO_LIMITS.min
              ? `Add at least ${PHOTO_LIMITS.min} photos to continue.`
              : `${data.photos.length} photo${data.photos.length !== 1 ? "s" : ""} · use at least one clear photo where people can see you`}
          </p>
        </>
      );

    case "bio":
      return (
        <>
          <textarea
            value={data.bio}
            onChange={(e) => onPatch({ bio: e.target.value.slice(0, LIMITS.bio) })}
            rows={4}
            aria-label="Bio"
            placeholder="Usually somewhere between the library, a coffee break, and a completely unnecessary late-night conversation."
            className="mt-6 w-full resize-none field-paper rounded-[0.9rem] border border-transparent px-4 py-3.5 text-[0.95rem] leading-relaxed outline-hidden transition focus:border-foreground"
          />
          <FieldProblem problem={problems.bio} />
          <div className="mt-2 flex justify-between text-xs text-muted-foreground">
            <span>Give them something to reply to.</span>
            <span>
              {data.bio.length}/{LIMITS.bio}
            </span>
          </div>
        </>
      );

    case "preview":
      return (
        <>
          <ProfilePreview profile={preview} />
          <div className="mt-6 flex gap-3">
            <button
              type="button"
              onClick={onEdit}
              className="flex-1 rounded-full border border-border bg-card py-3.5 text-sm font-semibold tap"
            >
              Edit
            </button>
            <button
              type="button"
              onClick={onConfirm}
              disabled={confirming}
              aria-busy={confirming}
              className="flex flex-[1.6] items-center justify-center gap-2 rounded-full bg-primary py-3.5 text-sm font-semibold text-ink tap disabled:opacity-70"
            >
              {confirming ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Saving…
                </>
              ) : (
                "Looks good ✦"
              )}
            </button>
          </div>
        </>
      );
  }
}

interface MultiSelectAnswerProps {
  stepKey: MultiSelectStepKey;
  data: OnboardingData;
  limitHint: string;
  problem: string | undefined;
  onToggle: (field: OnboardingMultiSelectField, value: string, max: number) => void;
}

/** Chips where several answers can be picked, ending with "Add your own". */
function MultiSelectAnswer({ stepKey, data, limitHint, problem, onToggle }: MultiSelectAnswerProps) {
  const { field, options, max, emptyHint } = MULTI_SELECT_STEPS[stepKey];
  const chosen = data[field];
  const list = useCustomOptions(options, chosen);
  // Options present on arrival cascade in; one added later just pops in.
  const [arrivalCount] = useState(list.options.length);
  const copy = CUSTOM_ANSWER_COPY[stepKey];

  return (
    <>
      <div className="mt-6 flex flex-wrap gap-2">
        {list.options.map((option, i) => (
          <Rise key={option} index={i < arrivalCount ? i : 0}>
            <MultiChip
              label={option}
              selected={chosen.includes(option)}
              onClick={() => onToggle(field, option, max)}
            />
          </Rise>
        ))}
        <AddOwn
          label="Add your own"
          fieldLabel={copy.fieldLabel}
          placeholder={copy.placeholder}
          maxLength={LIMITS.customOption}
          onAdd={(value) => {
            const option = list.resolve(value);
            if (!chosen.includes(option)) onToggle(field, option, max);
            return null;
          }}
        />
      </div>
      <FieldProblem problem={problem} />
      <div className="mt-4 min-h-[1.2rem]">
        {limitHint ? (
          <p className="text-xs font-medium text-destructive">{limitHint}</p>
        ) : (
          <p className="text-xs text-muted-foreground">
            {chosen.length ? `${chosen.length} selected` : emptyHint}
          </p>
        )}
      </div>
    </>
  );
}
