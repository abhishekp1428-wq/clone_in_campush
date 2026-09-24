import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { ACTIVITIES } from "@/config/activities";
import { OUR_QUESTION_ANSWER_LIMIT } from "@/data/duoActivities";
import {
  campusMemoryPrompt,
  nextCampusMemory,
  nextOurQuestion,
  ourQuestion,
} from "@/lib/activities";
import { EASE_OUT_QUINT, SPRING } from "@/lib/motion";
import { useApp } from "@/state/useApp";
import type { CampusMemoryRun, DuoRoomId, OurQuestionsRun } from "@/types";
import { ActivityShell, Portrait, ReadyToReveal, WaitingForPartner } from "./ActivityShell";
import type { ActivityScreenProps } from "./types";

const MIN_ANSWER = 3;

type WrittenKind = "our_questions" | "campus_memory";
type WrittenRun = OurQuestionsRun | CampusMemoryRun;

interface Copy {
  room: DuoRoomId;
  heading: string;
  support: string;
  revealHeading: string;
  again: string;
}

const COPY: Readonly<Record<WrittenKind, Copy>> = {
  our_questions: {
    room: "questions",
    heading: "Let's talk about something.",
    support: "Good questions make better conversations.",
    revealHeading: "You both said something interesting.",
    again: "Ask another",
  },
  campus_memory: {
    room: "campus",
    heading: "Your campus.",
    support: "Something only people from here would get.",
    revealHeading: "Only you two would get this.",
    again: "Another memory",
  },
};

/**
 * One written question, answered separately and revealed side by side — the
 * Questions Room, and Campus Memories in the Campus Room.
 */
export function WrittenAnswer({
  kind,
  duo,
  partner,
  me,
  presence,
  live,
  onClose,
  onTalk,
}: ActivityScreenProps & { kind: WrittenKind }) {
  const { lockOurQuestion, lockCampusMemory, revealRun } = useApp();
  const copy = COPY[kind];
  const answerId = useId();
  const openRun = duo.runs.find(
    (run): run is WrittenRun =>
      run.kind === kind && (run.status === "waitingForPartner" || run.status === "readyToReveal"),
  );
  const [sessionRunId, setSessionRunId] = useState<string | null>(openRun?.id ?? null);
  const [stage, setStage] = useState<"answer" | "countdown" | "revealed">("answer");
  const [draft, setDraft] = useState("");

  const run = duo.runs.find((r): r is WrittenRun => r.id === sessionRunId && r.kind === kind);
  const asked = new Set(duo.runs.flatMap((r) => (r.kind === kind ? [r.questionId] : [])));
  const lookup = kind === "our_questions" ? ourQuestion : campusMemoryPrompt;
  const nextQuestion = kind === "our_questions" ? nextOurQuestion : nextCampusMemory;
  const question = run ? lookup(run.questionId) : nextQuestion(duo.id, asked);

  const lockIn = () => {
    const answer = draft.trim();
    if (!question || answer.length < MIN_ANSWER) return;
    const id =
      kind === "our_questions"
        ? lockOurQuestion(duo.id, question.id, answer)
        : lockCampusMemory(duo.id, question.id, answer);
    if (id) setSessionRunId(id);
  };

  const askAnother = () => {
    setSessionRunId(null);
    setStage("answer");
    setDraft("");
  };

  const shell = (content: ReactNode) => (
    <ActivityShell
      title={ACTIVITIES[kind].title}
      room={copy.room}
      partner={{ person: partner, presence }}
      onClose={onClose}
    >
      {content}
    </ActivityShell>
  );

  if (!question) return shell(<p className="m-auto text-white/75">No questions left right now.</p>);

  const questionCard = (
    <motion.div
      key={question.id}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: EASE_OUT_QUINT }}
      className="mt-4 rounded-[1.6rem] bg-white/8 p-5 ring-1 ring-white/10"
    >
      <p className="font-display text-[1.45rem] leading-snug">{question.text}</p>
    </motion.div>
  );

  // Revealed: both answers, side by side.
  if (run && (stage === "revealed" || (run.status === "completed" && stage !== "countdown"))) {
    return shell(
      <>
        <h1 className="mt-5 text-center font-display text-[1.6rem] leading-snug">{copy.revealHeading}</h1>
        {questionCard}
        <div className="mt-4 space-y-3">
          <AnswerCard label="You" photo={me.photo} text={run.mine} from="left" delay={0.1} />
          <AnswerCard
            label={partner.name}
            photo={partner.photo}
            text={run.theirs ?? ""}
            from="right"
            delay={0.28}
          />
        </div>
        <div className="mt-auto flex flex-col gap-2 pt-6">
          <button
            type="button"
            onClick={onTalk}
            className="flex min-h-14 items-center justify-center gap-2 rounded-full bg-white text-sm font-semibold text-foreground tap"
          >
            Talk about this <ArrowRight className="h-4 w-4" aria-hidden />
          </button>
          <button
            type="button"
            onClick={askAnother}
            className="min-h-12 rounded-full text-sm font-semibold text-white/85 ring-1 ring-white/20 transition hover:bg-white/10"
          >
            {copy.again}
          </button>
        </div>
      </>,
    );
  }

  if (run && run.status === "waitingForPartner") {
    return shell(
      <>
        {questionCard}
        <WaitingForPartner
          partner={partner}
          live={live}
          lockedLabel="Your answer is locked in"
          onBack={onClose}
        />
      </>,
    );
  }

  if (run && (run.status === "readyToReveal" || stage === "countdown")) {
    return shell(
      <>
        {questionCard}
        <ReadyToReveal
          partner={partner}
          me={me}
          line={`${partner.name} has answered too.`}
          counting={stage === "countdown"}
          onReveal={() => setStage("countdown")}
          onCounted={() => {
            revealRun(duo.id, run.id);
            setStage("revealed");
          }}
        />
      </>,
    );
  }

  const tooShort = draft.trim().length < MIN_ANSWER;
  return shell(
    <>
      <h1 className="mt-5 font-display text-[1.75rem] leading-tight">{copy.heading}</h1>
      <p className="mt-1 text-sm text-white/65">{copy.support}</p>
      <AnimatePresence mode="wait">{questionCard}</AnimatePresence>
      <label htmlFor={answerId} className="sr-only">
        Your answer
      </label>
      <textarea
        id={answerId}
        value={draft}
        onChange={(event) => setDraft(event.target.value.slice(0, OUR_QUESTION_ANSWER_LIMIT))}
        rows={4}
        placeholder="Your answer…"
        className="mt-4 w-full resize-none rounded-[1.4rem] bg-white/95 px-4 py-3.5 text-[0.95rem] text-foreground outline-none placeholder:text-muted-foreground focus:ring-4 focus:ring-primary/30"
      />
      <p className="mt-1.5 text-right text-xs tabular-nums text-white/50">
        {draft.length}/{OUR_QUESTION_ANSWER_LIMIT}
      </p>
      <div className="mt-auto pt-4">
        <p className="mb-3 flex items-center justify-center gap-2 text-xs text-white/60">
          <Portrait src={partner.photo} label={partner.name} size={20} className="ring-1" />
          {partner.name} answers separately. You'll see both together.
        </p>
        <button
          type="button"
          onClick={lockIn}
          disabled={tooShort}
          className="min-h-14 w-full rounded-full bg-white text-sm font-semibold text-foreground transition disabled:bg-white/20 disabled:text-white/50 tap"
        >
          Lock in answer
        </button>
      </div>
    </>,
  );
}

function AnswerCard({
  label,
  photo,
  text,
  from,
  delay,
}: {
  label: string;
  photo: string | undefined;
  text: string;
  from: "left" | "right";
  delay: number;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, x: from === "left" ? -24 : 24 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ ...SPRING.soft, delay }}
      className="rounded-[1.4rem] bg-white p-4 text-foreground shadow-xl"
    >
      <p className="flex items-center gap-2 text-[0.68rem] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        <Portrait src={photo} label={label} size={22} className="ring-0" />
        {label}
      </p>
      <p className="mt-2 text-[0.98rem] leading-relaxed">{text}</p>
    </motion.div>
  );
}

export function OurQuestions(props: ActivityScreenProps) {
  return <WrittenAnswer {...props} kind="our_questions" />;
}

export function CampusMemory(props: ActivityScreenProps) {
  return <WrittenAnswer {...props} kind="campus_memory" />;
}
