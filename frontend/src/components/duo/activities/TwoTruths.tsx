import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Check, X } from "lucide-react";
import { useEffect, useId, useState, type ReactNode } from "react";
import { ACTIVITIES } from "@/config/activities";
import {
  TWO_TRUTHS_STATEMENT_MAX,
  TWO_TRUTHS_STATEMENT_MIN,
  TWO_TRUTHS_STATEMENTS,
} from "@/data/duoActivities";
import { EASE_OUT_QUINT, SPRING } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { useApp } from "@/state/useApp";
import { currentRun } from "@/state/duo/activities";
import type { TwoTruthsRun } from "@/types";
import type { PlanLimit } from "./ActivityShell";
import {
  ActivityLoading,
  ActivityProblem,
  ActivityShell,
  Portrait,
  WaitingForPartner,
} from "./ActivityShell";
import type { ActivityScreenProps } from "./types";
import { useRun } from "./useRun";

const TITLE = ACTIVITIES.two_truths.title;

/**
 * Two Truths: one of you writes three things, one of which isn't true; the
 * other finds it. The lie stays sealed on the server until the guess is in.
 * With nothing open, you write yours; with theirs open, you guess.
 */
export function TwoTruths({ duo, partner, presence, live, onClose, onTalk }: ActivityScreenProps) {
  const { loadActivities } = useApp();
  // The run is only made once someone has written their three (so nobody waits
  // on a Two Truths that was opened and left empty).
  const { run: started, error, limit, busy, answer, begin, restart } = useRun(duo, "two_truths", {
    start: false,
  });
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    loadActivities(duo.id).then(
      () => current && setLoaded(true),
      () => current && setLoadError("Couldn't reach Campus Crush. Check your connection."),
    );
    return () => {
      current = false;
    };
  }, [duo.id, loadActivities, attempt]);

  // The open run; or, until "Write three more", how yours went.
  const [fresh, setFresh] = useState(false);
  const latest = currentRun(duo, "two_truths");
  const shownLatest =
    latest && (latest.status !== "completed" || (!fresh && latest.author === "me")) ? latest : undefined;
  const run = started ?? shownLatest;
  const [picked, setPicked] = useState<number | null>(null);

  const shell = (children: ReactNode) => (
    <ActivityShell title={TITLE} room="games" partner={{ person: partner, presence }} onClose={onClose}>
      {children}
    </ActivityShell>
  );

  if (!loaded && !run) {
    return (
      <ActivityLoading
        limit={limit}
        title={TITLE}
        room="games"
        error={loadError}
        loadingLabel={`Getting ${partner.name}'s three things…`}
        onRetry={() => {
          setLoadError(null);
          setAttempt((count) => count + 1);
        }}
        onClose={onClose}
      />
    );
  }

  // Nothing open (or yours, not written yet): write your three.
  if (!run || (run.author === "me" && run.statements === null)) {
    return shell(
      <WriteThree
        partnerName={partner.name}
        busy={busy}
        error={error}
        limit={limit}
        onSubmit={async (statements, lieIndex) => {
          const target = run ?? (await begin());
          if (!target) return;
          await answer("statements", { type: "statements", statements, lieIndex }, target.id);
        }}
      />,
    );
  }

  if (run.author === "them" && run.statements === null) {
    return shell(
      <WaitingForPartner
        partner={partner}
        live={live}
        lockedLabel={`${partner.name} is writing theirs`}
        onBack={onClose}
      />,
    );
  }

  if (run.author === "me") {
    return shell(
      <YourThree
        run={run}
        partnerName={partner.name}
        live={live}
        onClose={onClose}
        onTalk={onTalk}
        onAgain={() => {
          restart();
          setFresh(true);
        }}
      />,
    );
  }

  // Theirs: find the one that isn't true.
  const statements = run.statements ?? [];
  const revealed = run.guess !== null && run.lieIndex !== null;
  const lieIndex = run.lieIndex ?? -1;
  const right = run.guess === lieIndex;

  return shell(
    <>
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: EASE_OUT_QUINT }}
        className="mt-6 text-center"
      >
        <Portrait src={partner.photo} label={partner.name} size={64} className="mx-auto" />
        <h1 className="mt-4 font-display text-[1.7rem] leading-tight">
          Two of these are true.
        </h1>
        <p className="mt-1.5 text-sm text-white/70">Which one isn't true?</p>
      </motion.div>

      <ul className="mt-6 space-y-3">
        {statements.map((statement, i) => {
          const isLie = i === lieIndex;
          const chosen = (revealed ? run.guess : picked) === i;
          return (
            <motion.li
              key={statement}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...SPRING.card, delay: 0.1 + i * 0.07 }}
            >
              <button
                type="button"
                disabled={revealed || busy}
                aria-pressed={chosen}
                onClick={() => setPicked(i)}
                className={cn(
                  "relative flex w-full items-start gap-3 rounded-[1.4rem] px-4 py-4 text-left transition-colors",
                  revealed
                    ? isLie
                      ? "bg-paper text-ink shadow-2xl"
                      : "bg-white/10 text-white/70 ring-1 ring-white/10"
                    : chosen
                      ? "bg-paper text-ink shadow-xl"
                      : "bg-white/10 text-white ring-1 ring-white/15 hover:bg-white/15",
                )}
              >
                <span
                  className={cn(
                    "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[0.77rem] font-bold",
                    revealed && isLie
                      ? "bg-destructive text-ink"
                      : chosen
                        ? "bg-primary-strong text-primary-foreground"
                        : "bg-white/15 text-white/70",
                  )}
                >
                  {revealed && isLie ? <X className="h-3.5 w-3.5" /> : i + 1}
                </span>
                <span className="text-[0.98rem] leading-snug">{statement}</span>
              </button>
            </motion.li>
          );
        })}
      </ul>

      <div className="mt-auto pt-6">
        <AnimatePresence mode="wait">
          {revealed ? (
            <motion.div key="result" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="text-center">
              <p className="font-display text-[1.45rem]">{right ? "You got it." : "Not quite."}</p>
              <p className="mt-1 text-sm text-white/75">
                {right
                  ? `That one wasn't true. The rest are ${partner.name}, exactly.`
                  : `The one that isn't true: “${statements[lieIndex] ?? ""}”`}
              </p>
              <p className="mt-2 text-sm text-white/60">Now you know.</p>
              <div className="mt-5 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={onTalk}
                  className="flex min-h-14 items-center justify-center gap-2 rounded-full bg-paper text-sm font-semibold text-ink tap"
                >
                  Ask about it <ArrowRight className="h-4 w-4" aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-12 rounded-full text-sm font-semibold text-white/80 ring-1 ring-white/20 transition hover:bg-white/10"
                >
                  Back to your Duo
                </button>
              </div>
            </motion.div>
          ) : (
            <motion.div key="lock" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <ActivityProblem error={error} limit={limit} />
              <button
                type="button"
                onClick={() => {
                  if (picked !== null) {
                    answer("guess", { type: "guess", guess: picked }, run.id).catch(() => undefined);
                  }
                }}
                disabled={picked === null || busy}
                className="flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-paper text-sm font-semibold text-ink transition disabled:bg-white/20 disabled:text-white/50 tap"
              >
                <Check className="h-4 w-4" aria-hidden /> That's the one
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </>,
  );
}

/** Your three, written: waiting for their guess, then how it went. */
function YourThree({
  run,
  partnerName,
  live,
  onClose,
  onTalk,
  onAgain,
}: {
  run: TwoTruthsRun;
  partnerName: string;
  live: boolean;
  onClose: () => void;
  onTalk: () => void;
  onAgain: () => void;
}) {
  const statements = run.statements ?? [];
  const guessed = run.guess !== null;
  const found = guessed && run.guess === run.lieIndex;
  return (
    <>
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: EASE_OUT_QUINT }}
        className="mt-6 text-center"
      >
        <h1 className="font-display text-[1.7rem] leading-tight">
          {guessed ? (found ? `${partnerName} spotted it.` : `${partnerName} didn't spot it.`) : "Your three are in."}
        </h1>
        <p className="mt-1.5 text-sm text-white/70">
          {guessed
            ? found
              ? "They found the one that isn't true."
              : `They thought “${statements[run.guess ?? -1] ?? ""}” wasn't true.`
            : live
              ? `${partnerName} is guessing now.`
              : `${partnerName} guesses when they open it.`}
        </p>
      </motion.div>
      <ul className="mt-6 space-y-3">
        {statements.map((statement, i) => (
          <motion.li
            key={statement}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...SPRING.card, delay: 0.1 + i * 0.07 }}
            className={cn(
              "flex items-start gap-3 rounded-[1.4rem] px-4 py-4",
              i === run.lieIndex ? "bg-paper text-ink shadow-xl" : "bg-white/10 text-white/80 ring-1 ring-white/10",
            )}
          >
            <span
              className={cn(
                "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[0.77rem] font-bold",
                i === run.lieIndex ? "bg-destructive text-ink" : "bg-white/15 text-white/70",
              )}
            >
              {i === run.lieIndex ? <X className="h-3.5 w-3.5" /> : i + 1}
            </span>
            <span className="text-[0.98rem] leading-snug">{statement}</span>
          </motion.li>
        ))}
      </ul>
      <div className="mt-auto flex flex-col gap-2 pt-6">
        {guessed && (
          <button
            type="button"
            onClick={onTalk}
            className="flex min-h-14 items-center justify-center gap-2 rounded-full bg-paper text-sm font-semibold text-ink tap"
          >
            Tell them the story <ArrowRight className="h-4 w-4" aria-hidden />
          </button>
        )}
        {guessed && (
          <button
            type="button"
            onClick={onAgain}
            className="min-h-12 rounded-full text-sm font-semibold text-white/85 ring-1 ring-white/20 transition hover:bg-white/10"
          >
            Write three more
          </button>
        )}
        <button
          type="button"
          onClick={onClose}
          className="min-h-12 rounded-full text-sm font-semibold text-white/80 ring-1 ring-white/20 transition hover:bg-white/10"
        >
          Back to your Duo
        </button>
      </div>
    </>
  );
}

/** Three things about you, one of which isn't true. */
function WriteThree({
  partnerName,
  busy,
  error,
  limit,
  onSubmit,
}: {
  partnerName: string;
  busy: boolean;
  error: string | null;
  limit: PlanLimit | null;
  onSubmit: (statements: string[], lieIndex: number) => Promise<void>;
}) {
  const baseId = useId();
  const [drafts, setDrafts] = useState<string[]>(() => Array.from({ length: TWO_TRUTHS_STATEMENTS }, () => ""));
  const [lie, setLie] = useState<number | null>(null);
  const trimmed = drafts.map((draft) => draft.trim());
  const ready =
    lie !== null &&
    trimmed.every((text) => text.length >= TWO_TRUTHS_STATEMENT_MIN) &&
    new Set(trimmed.map((text) => text.toLowerCase())).size === trimmed.length;

  return (
    <>
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: EASE_OUT_QUINT }}
        className="mt-5"
      >
        <h1 className="font-display text-[1.75rem] leading-tight">Two truths and a lie.</h1>
        <p className="mt-1 text-sm text-white/65">
          Write three things about you. Mark the one that isn't true; {partnerName} tries to find it.
        </p>
      </motion.div>
      <ol className="mt-5 space-y-3">
        {drafts.map((draft, i) => (
          <li key={i} className="rounded-[1.4rem] bg-white/8 p-3 ring-1 ring-white/10">
            <label htmlFor={`${baseId}-${i}`} className="sr-only">
              Statement {i + 1}
            </label>
            <input
              id={`${baseId}-${i}`}
              value={draft}
              onChange={(event) =>
                setDrafts((current) =>
                  current.map((value, j) => (j === i ? event.target.value.slice(0, TWO_TRUTHS_STATEMENT_MAX) : value)),
                )
              }
              placeholder={i === 0 ? "I've…" : i === 1 ? "I once…" : "I can…"}
              className="field-paper w-full rounded-xl px-3.5 py-3 text-base font-medium outline-hidden focus:ring-4 focus:ring-primary/30"
            />
            <button
              type="button"
              aria-pressed={lie === i}
              onClick={() => setLie(i)}
              className={cn(
                "mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors",
                lie === i ? "bg-destructive text-ink" : "bg-white/10 text-white/75 hover:bg-white/15",
              )}
            >
              <X className="h-3 w-3" aria-hidden /> {lie === i ? "This one isn't true" : "Not true?"}
            </button>
          </li>
        ))}
      </ol>
      <div className="mt-auto pt-5">
        <ActivityProblem error={error} limit={limit} />
        <button
          type="button"
          onClick={() => {
            if (ready && lie !== null) onSubmit(trimmed, lie).catch(() => undefined);
          }}
          disabled={!ready || busy}
          className="min-h-14 w-full rounded-full bg-paper text-sm font-semibold text-ink transition disabled:bg-white/20 disabled:text-white/50 tap"
        >
          Lock in
        </button>
      </div>
    </>
  );
}
