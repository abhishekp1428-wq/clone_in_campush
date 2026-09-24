import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { Celebration } from "@/components/onboarding/Celebration";
import { EditSectionsSheet } from "@/components/onboarding/EditSectionsSheet";
import {
  ChapterTransition,
  OnboardingIntro,
} from "@/components/onboarding/FlowScreens";
import { PlanScreen } from "@/components/onboarding/PlanScreen";
import { QuestionStep } from "@/components/onboarding/QuestionStep";
import { ContinueButton, StepShell } from "@/components/onboarding/StepShell";
import { CHAPTER_BREAKS, STEPS, stepIndexOf } from "@/config/onboarding";
import { useTimeouts } from "@/hooks/useTimeouts";
import { ageFromDateParts } from "@/lib/date";
import { EASE_OUT_QUINT, STEP_SLIDE_VARIANTS } from "@/lib/motion";
import {
  buildProfilePreview,
  buildUserProfile,
  createEmptyOnboardingData,
  isStepComplete,
} from "@/lib/onboarding";
import {
  clearOnboardingDraft,
  loadOnboardingDraft,
  saveOnboardingDraft,
} from "@/state/onboardingDraft";
import { useApp } from "@/state/useApp";
import type {
  OnboardingData,
  OnboardingMultiSelectField,
  OnboardingPromptField,
  OnboardingStepKey,
  Plan,
  Prompt,
} from "@/types";

type Phase = "intro" | "question" | "chapter" | "celebration" | "plans";

const PREVIEW_INDEX = stepIndexOf("preview");
const LIMIT_HINT_MS = 2200;
const CHAPTER_MS = { normal: 950, reduced: 250 };

export default function Onboarding() {
  const navigate = useNavigate();
  const {
    completeOnboarding,
    signupDraft,
    onboardingComplete,
    plan: chosenPlan,
    choosePlan,
  } = useApp();
  const reduce = useReducedMotion();
  const later = useTimeouts();

  // Where to start: a finished profile goes to plan selection; otherwise resume the draft.
  const [initial] = useState(() => {
    const draft = loadOnboardingDraft();
    const resumeQuestions = !onboardingComplete && draft?.phase === "question";
    const phase: Phase = onboardingComplete
      ? "plans"
      : draft?.phase === "question"
        ? "question"
        : "intro";
    const data: OnboardingData = {
      ...createEmptyOnboardingData(),
      ...draft?.data,
      name: draft?.data.name || signupDraft?.name || "",
      photos:
        draft?.data.photos ?? (signupDraft?.photo ? [signupDraft.photo] : []),
    };
    return {
      phase,
      stepIndex: resumeQuestions && draft ? draft.stepIndex : 0,
      data,
      // Someone who already finished everything goes straight to Discover.
      skipToDiscover: onboardingComplete && chosenPlan !== null,
    };
  });

  const [phase, setPhase] = useState<Phase>(initial.phase);
  const [stepIndex, setStepIndex] = useState(initial.stepIndex);
  const [data, setData] = useState<OnboardingData>(initial.data);
  const [chapterIndex, setChapterIndex] = useState(0);
  const [dir, setDir] = useState(1);
  /** True while revisiting a question from the preview's edit sheet. */
  const [editingFromPreview, setEditingFromPreview] = useState(false);
  const [limitHint, setLimitHint] = useState("");
  const [editOpen, setEditOpen] = useState(false);
  /** Set by a step that's still settling an answer (checking a username). */
  const [stepBlocked, setStepBlocked] = useState(false);

  const redirected = useRef(false);
  useEffect(() => {
    if (initial.skipToDiscover && !redirected.current) {
      redirected.current = true;
      navigate(ROUTES.discover, { replace: true });
    }
  }, [initial.skipToDiscover, navigate]);

  // Draft persistence — refresh resumes exactly where the student was.
  useEffect(() => {
    if (onboardingComplete) return;
    if (phase !== "intro" && phase !== "question") return;
    saveOnboardingDraft({ phase, stepIndex, data });
  }, [phase, stepIndex, data, onboardingComplete]);

  const patch = (changes: Partial<OnboardingData>) =>
    setData((d) => ({ ...d, ...changes }));

  const setPrompt = (field: OnboardingPromptField, prompt: Prompt) =>
    setData((d) => {
      const next = { ...d };
      next[field] = prompt;
      return next;
    });

  const toggle = (
    field: OnboardingMultiSelectField,
    value: string,
    max: number,
  ) => {
    if (data[field].includes(value)) {
      setData((d) => {
        const next = { ...d };
        next[field] = d[field].filter((x) => x !== value);
        return next;
      });
      return;
    }
    if (data[field].length >= max) {
      setLimitHint(`Pick up to ${max}.`);
      later(() => setLimitHint(""), LIMIT_HINT_MS);
      return;
    }
    setData((d) => {
      const next = { ...d };
      next[field] = [...d[field], value];
      return next;
    });
  };

  const age = useMemo(
    () => ageFromDateParts(data.dobDay, data.dobMonth, data.dobYear),
    [data.dobDay, data.dobMonth, data.dobYear],
  );

  const step = STEPS[stepIndex] ?? STEPS[0];
  const valid = isStepComplete(step.key, data, age) && !stepBlocked;

  const goStep = (next: number) => {
    setDir(next >= stepIndex ? 1 : -1);
    setStepIndex(next);
    setPhase("question");
    setLimitHint("");
    setStepBlocked(false);
  };

  const advance = () => {
    if (editingFromPreview) {
      setEditingFromPreview(false);
      goStep(PREVIEW_INDEX);
      return;
    }
    const chapter = CHAPTER_BREAKS.findIndex((c) => c.after === step.key);
    if (chapter !== -1) {
      setDir(1);
      setChapterIndex(chapter);
      setPhase("chapter");
      setStepBlocked(false);
      return;
    }
    goStep(stepIndex + 1);
  };

  const back = () => {
    if (editingFromPreview) {
      setEditingFromPreview(false);
      goStep(PREVIEW_INDEX);
      return;
    }
    if (stepIndex === 0) {
      setPhase("intro");
      return;
    }
    goStep(stepIndex - 1);
  };

  // Chapter transitions advance on their own — no extra tap.
  useEffect(() => {
    if (phase !== "chapter") return;
    const chapter = CHAPTER_BREAKS[chapterIndex];
    if (!chapter) return;
    const next = stepIndexOf(chapter.after) + 1;
    const timer = window.setTimeout(
      () => {
        setDir(1);
        setStepIndex(next);
        setPhase("question");
        setLimitHint("");
        setStepBlocked(false);
      },
      reduce ? CHAPTER_MS.reduced : CHAPTER_MS.normal,
    );
    return () => window.clearTimeout(timer);
  }, [phase, chapterIndex, reduce]);

  const saveProfile = () => {
    completeOnboarding(buildUserProfile(data, age));
    setPhase("celebration");
  };

  // Discover plays the "You're all set" arrival, so go straight there.
  const finishWithPlan = (plan: Plan) => {
    clearOnboardingDraft();
    choosePlan(plan.id);
    navigate(ROUTES.discover, { replace: true });
  };

  const editSection = (key: OnboardingStepKey) => {
    setEditOpen(false);
    setEditingFromPreview(true);
    setDir(-1);
    setStepIndex(stepIndexOf(key));
    setPhase("question");
    setStepBlocked(false);
  };

  const preview = useMemo(() => buildProfilePreview(data, age), [data, age]);

  // The celebration zooms away into plan selection.
  if (phase === "celebration" || phase === "plans") {
    return (
      <AnimatePresence mode="wait">
        {phase === "celebration" ? (
          <Celebration
            key="celebration"
            name={data.name.trim()}
            onContinue={() => setPhase("plans")}
          />
        ) : (
          <motion.div
            key="plans"
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: EASE_OUT_QUINT }}
          >
            <PlanScreen onChoose={finishWithPlan} />
          </motion.div>
        )}
      </AnimatePresence>
    );
  }

  const footer =
    step.key === "preview" ? null : (
      <ContinueButton
        disabled={!valid}
        onClick={advance}
        label={
          editingFromPreview
            ? "Save"
            : stepIndex === PREVIEW_INDEX - 1
              ? "Preview profile"
              : "Continue"
        }
      />
    );

  const screenKey =
    phase === "question"
      ? `s${stepIndex}`
      : phase === "chapter"
        ? `chapter${chapterIndex}`
        : phase;

  return (
    <div className="mx-auto w-full max-w-md">
      <AnimatePresence mode="wait" custom={dir}>
        <motion.div
          key={screenKey}
          custom={dir}
          variants={STEP_SLIDE_VARIANTS}
          initial="enter"
          animate="center"
          exit="exit"
          transition={reduce ? { duration: 0.15 } : undefined}
          className="flex flex-col"
        >
          {phase === "intro" ? (
            <OnboardingIntro
              onStart={() => {
                setDir(1);
                setStepIndex(0);
                setPhase("question");
              }}
            />
          ) : phase === "chapter" ? (
            <ChapterTransition text={CHAPTER_BREAKS[chapterIndex]?.text ?? ""} />
          ) : (
            <StepShell step={stepIndex} direction={dir} onBack={back} footer={footer}>
              <QuestionStep
                step={step}
                data={data}
                age={age}
                limitHint={limitHint}
                preview={preview}
                onBlockedChange={setStepBlocked}
                onPatch={patch}
                onToggle={toggle}
                onSetPrompt={setPrompt}
                onEdit={() => setEditOpen(true)}
                onConfirm={saveProfile}
              />
            </StepShell>
          )}
        </motion.div>
      </AnimatePresence>

      <EditSectionsSheet
        open={editOpen}
        onClose={() => setEditOpen(false)}
        onPick={editSection}
      />
    </div>
  );
}
