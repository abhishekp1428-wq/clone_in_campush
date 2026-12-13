import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { CloudOff, Loader2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { canPurchaseHere } from "@/lib/platform";
import { Celebration } from "@/components/onboarding/Celebration";
import { EditSectionsSheet } from "@/components/onboarding/EditSectionsSheet";
import {
  ChapterTransition,
  OnboardingIntro,
} from "@/components/onboarding/FlowScreens";
import { PlanScreen } from "@/components/onboarding/PlanScreen";
import { QuestionStep } from "@/components/onboarding/QuestionStep";
import { ContinueButton, StepShell } from "@/components/onboarding/StepShell";
import { EmptyState } from "@/components/ui/Feedback";
import { useToast } from "@/components/ui/use-toast";
import { CHAPTER_BREAKS, STEPS, stepIndexOf } from "@/config/onboarding";
import { useTimeouts } from "@/hooks/useTimeouts";
import { ageFromDateParts } from "@/lib/date";
import { EASE_OUT_QUINT, STEP_SLIDE_VARIANTS } from "@/lib/motion";
import {
  buildProfilePreview,
  createEmptyOnboardingData,
  type FieldProblems,
  isStepComplete,
  problemsLeft,
} from "@/lib/onboarding";
import { mediaService, profileService } from "@/services";
import { describeError, isApiError } from "@/services/api";
import { useApp, useSignedInUser } from "@/state/useApp";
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
/** Progress is saved to the server this long after the last change. */
const AUTOSAVE_MS = 500;

/** Which question to reopen for a problem the server found (its `fields` keys). */
const STEP_FOR_FIELD: Readonly<Record<string, OnboardingStepKey>> = {
  name: "name",
  username: "name",
  birthDate: "dob",
  identity: "gender",
  selfDescription: "gender",
  program: "study",
  year: "study",
  semester: "study",
  graduationYear: "study",
  city: "based",
  campusLocation: "based",
  intention: "intention",
  customIntention: "intention",
  interests: "interests",
  vibes: "vibes",
  campusRhythm: "rhythm",
  redFlags: "redFlags",
  customRedFlag: "redFlags",
  firstHangout: "hangout",
  prompts: "prompt1",
  "prompts.0": "prompt1",
  photos: "photos",
  bio: "bio",
};

/** The photo list was refused (a photo gone, or still processing): back to the photos. */
const PHOTO_PROBLEMS: readonly string[] = [
  "photo_not_found",
  "photo_not_ready",
  "photos_duplicate",
  "photos_maximum",
];

function firstStepWithProblem(fields: Readonly<Record<string, string>>): number | null {
  const indexes = Object.keys(fields)
    .map((field) => STEP_FOR_FIELD[field])
    .filter((key): key is OnboardingStepKey => key !== undefined)
    .map(stepIndexOf);
  return indexes.length ? Math.min(...indexes) : null;
}

const VERIFICATION_ERROR_CODES = new Set([
  "human_verification_required",
  "id_verification_required",
]);

function progressLoadErrorMessage(error: unknown): string {
  if (!isApiError(error)) return describeError(error);
  if (
    error.kind === "network" ||
    error.kind === "timeout" ||
    error.code === "api_unreachable"
  ) {
    return "Check your connection and try again. Nothing you answered is lost.";
  }
  return describeError(error);
}

export default function Onboarding() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { college } = useSignedInUser();
  const {
    completeOnboarding,
    onboardingComplete,
    planStepDone,
    finishPlanStep,
  } = useApp();
  const reduce = useReducedMotion();
  const later = useTimeouts();

  // The server keeps the progress; nothing is shown until it has answered.
  const [loading, setLoading] = useState<"loading" | "ready" | "failed">(
    onboardingComplete ? "ready" : "loading",
  );
  const [loadErrorBody, setLoadErrorBody] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const hasUserChanges = useRef(false);
  const [phase, setPhase] = useState<Phase>(onboardingComplete ? "plans" : "intro");
  const [stepIndex, setStepIndex] = useState(0);
  const [data, setData] = useState<OnboardingData>(() => ({
    ...createEmptyOnboardingData(),
    college: college.name,
  }));
  const [chapterIndex, setChapterIndex] = useState(0);
  const [dir, setDir] = useState(1);
  /** True while revisiting a question from the preview's edit sheet. */
  const [editingFromPreview, setEditingFromPreview] = useState(false);
  const [limitHint, setLimitHint] = useState("");
  const [editOpen, setEditOpen] = useState(false);
  /** Set by a step that's still settling an answer (checking a username). */
  const [stepBlocked, setStepBlocked] = useState(false);
  const [confirming, setConfirming] = useState(false);
  /** What the server refused at the end, until that answer is changed. */
  const [problems, setProblems] = useState<FieldProblems>({});

  // Someone who already finished everything goes straight to Discover.
  const redirected = useRef(false);
  useEffect(() => {
    if (onboardingComplete && planStepDone && !redirected.current) {
      redirected.current = true;
      navigate(ROUTES.campus, { replace: true });
    }
  }, [onboardingComplete, planStepDone, navigate]);

  // The photos are the profile's photos on the server: each change (a new
  // upload, the order, a removal) is saved as it happens, one save at a time.
  const savedPhotoIds = useRef("");
  const photoSaves = useRef<Promise<void>>(Promise.resolve());
  const photoIds = useMemo(() => data.photos.map((photo) => photo.id), [data.photos]);

  // Resume from the server: another device, a closed browser, a refresh.
  useEffect(() => {
    if (onboardingComplete) return;
    let cancelled = false;
    setLoading("loading");
    setLoadErrorBody("");
    Promise.all([profileService.getOnboarding(), mediaService.getProfilePhotos()])
      .then(async ([progress, photos]) => {
        if (cancelled) return;
        if (progress.completed) {
          // Finished on another device since this session started.
          const profile = await profileService.getOwnProfile();
          if (cancelled) return;
          if (profile) completeOnboarding(profile);
          setPhase("plans");
          setLoading("ready");
          return;
        }
        // Nothing saved yet keeps the app's own starting answers (the campus city…).
        hasUserChanges.current = false;
        savedPhotoIds.current = photos.map((photo) => photo.id).join(",");
        setData((current) => ({ ...current, ...(progress.saved ? progress.data : {}), photos }));
        setPhase(progress.phase);
        setStepIndex(progress.phase === "question" ? progress.stepIndex : 0);
        setLoading("ready");
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (isApiError(error)) {
          if (error.isUnauthenticated) {
            navigate(ROUTES.welcome, { replace: true });
            return;
          }
          if (VERIFICATION_ERROR_CODES.has(error.code)) {
            navigate(ROUTES.signup, { replace: true });
            return;
          }
        }
        setLoadErrorBody(progressLoadErrorMessage(error));
        setLoading("failed");
      });
    return () => {
      cancelled = true;
    };
  }, [loadAttempt, onboardingComplete, completeOnboarding, navigate]);

  // Autosave to the server shortly after each user change. A failed save is retried
  // by the next one, and finishing sends every answer anyway.
  useEffect(() => {
    if (loading !== "ready" || onboardingComplete || !hasUserChanges.current) return;
    if (phase !== "intro" && phase !== "question") return;
    const timer = window.setTimeout(() => {
      profileService.saveOnboarding({ phase, stepIndex, data }).catch(() => undefined);
    }, AUTOSAVE_MS);
    return () => window.clearTimeout(timer);
  }, [loading, onboardingComplete, phase, stepIndex, data]);

  useEffect(() => {
    if (loading !== "ready" || onboardingComplete) return;
    const key = photoIds.join(",");
    if (key === savedPhotoIds.current) return;
    photoSaves.current = photoSaves.current
      .then(() => mediaService.setProfilePhotos(photoIds))
      .then(() => {
        savedPhotoIds.current = key;
      })
      .catch(() => undefined); // the next change, or finishing, saves them again
  }, [loading, onboardingComplete, photoIds]);

  const patch = (changes: Partial<OnboardingData>) => {
    hasUserChanges.current = true;
    setProblems((was) => problemsLeft(was, Object.keys(changes)));
    setData((d) => ({ ...d, ...changes }));
  };

  const setPrompt = (field: OnboardingPromptField, prompt: Prompt) => {
    hasUserChanges.current = true;
    setProblems((was) => problemsLeft(was, ["prompts"]));
    setData((d) => {
      const next = { ...d };
      next[field] = prompt;
      return next;
    });
  };

  const toggle = (
    field: OnboardingMultiSelectField,
    value: string,
    max: number,
  ) => {
    setProblems((was) => problemsLeft(was, [field]));
    if (data[field].includes(value)) {
      hasUserChanges.current = true;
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
    hasUserChanges.current = true;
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

  const goStep = useCallback(
    (next: number) => {
      hasUserChanges.current = true;
      setDir(next >= stepIndex ? 1 : -1);
      setStepIndex(next);
      setPhase("question");
      setLimitHint("");
      setStepBlocked(false);
    },
    [stepIndex],
  );

  const advance = () => {
    hasUserChanges.current = true;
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
      hasUserChanges.current = true;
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

  /** The server checks every answer and creates the profile. */
  const saveProfile = async () => {
    if (confirming) return;
    setConfirming(true);
    try {
      await photoSaves.current;
      await mediaService.setProfilePhotos(photoIds);
      savedPhotoIds.current = photoIds.join(",");
      completeOnboarding(await profileService.completeOnboarding(data));
      setPhase("celebration");
    } catch (error) {
      if (isApiError(error) && error.code === "onboarding_already_completed") {
        // A double tap, or finished on another device: it's done either way.
        const profile = await profileService.getOwnProfile().catch(() => null);
        if (profile) {
          completeOnboarding(profile);
          setPhase("celebration");
          return;
        }
      }
      if (isApiError(error) && PHOTO_PROBLEMS.includes(error.code)) {
        toast({ title: "Your photos need another look", description: error.message });
        setEditingFromPreview(true);
        goStep(stepIndexOf("photos"));
      } else if (isApiError(error) && error.code === "profile_invalid") {
        setProblems(error.fields);
        const problem = Object.values(error.fields)[0];
        toast({ title: "Some answers need another look", description: problem });
        const first = firstStepWithProblem(error.fields);
        if (first !== null) {
          setEditingFromPreview(true);
          goStep(first);
        }
      } else {
        toast({ title: "Couldn't save your profile", description: describeError(error) });
      }
    } finally {
      setConfirming(false);
    }
  };

  // Discover plays the "You're all set" arrival, so go straight there.
  // Plans can't be bought yet: every choice starts on the plan the server gives (Free).
  const finishWithPlan = (plan: Plan) => {
    finishPlanStep();
    // A paid plan they can buy goes straight to paying for it; anything else
    // starts them on Free in Discover.
    const buying = plan.id !== "free" && plan.purchasable !== false && canPurchaseHere();
    navigate(buying ? `${ROUTES.plan}?plan=${plan.id}` : ROUTES.campus, { replace: true });
  };

  const editSection = (key: OnboardingStepKey) => {
    hasUserChanges.current = true;
    setEditOpen(false);
    setEditingFromPreview(true);
    setDir(-1);
    setStepIndex(stepIndexOf(key));
    setPhase("question");
    setStepBlocked(false);
  };

  const preview = useMemo(() => buildProfilePreview(data, age), [data, age]);

  if (loading === "loading") {
    return (
      <div className="flex min-h-app items-center justify-center" role="status" aria-label="Loading your progress">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-hidden />
      </div>
    );
  }
  if (loading === "failed") {
    return (
      <div className="flex min-h-app items-center justify-center">
        <EmptyState
          icon={CloudOff}
          title="Couldn't load your progress."
          body={
            loadErrorBody ||
            "Check your connection and try again. Nothing you answered is lost."
          }
          action={
            <button
              type="button"
              onClick={() => setLoadAttempt((n) => n + 1)}
              className="min-h-12 rounded-full bg-primary px-8 text-sm font-semibold text-ink tap"
            >
              Try again
            </button>
          }
        />
      </div>
    );
  }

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
                hasUserChanges.current = true;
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
                problems={problems}
                preview={preview}
                onBlockedChange={setStepBlocked}
                onPatch={patch}
                onToggle={toggle}
                onSetPrompt={setPrompt}
                onEdit={() => setEditOpen(true)}
                onConfirm={() => void saveProfile()}
                confirming={confirming}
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
