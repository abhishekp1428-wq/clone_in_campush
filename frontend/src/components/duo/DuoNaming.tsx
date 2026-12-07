import { type FormEvent, useState } from "react";
import { cn } from "@/lib/utils";
import { describeError } from "@/services/api";
import type { DuoNaming } from "@/types";

const PILL = "flex min-h-12 w-full items-center justify-center rounded-full font-title text-[0.969rem]";
const QUIET = cn(PILL, "ring-1 ring-inset ring-border transition-colors hover:bg-card");

/** A name both of you agree on: what it is, what's waiting, and a box to propose one. */
export function NameEditor({
  naming,
  partnerName,
  onPropose,
  onAnswer,
}: {
  naming: DuoNaming;
  partnerName: string;
  onPropose: (name: string) => Promise<void>;
  onAnswer: (accept: boolean) => Promise<void>;
}) {
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const proposal = naming.proposal;

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setProblem(null);
    try {
      await work();
      setDraft("");
    } catch (error) {
      setProblem(describeError(error));
    } finally {
      setBusy(false);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (draft.trim().length >= 3) void run(() => onPropose(draft.trim()));
  };

  return (
    <div className="space-y-4">
      <p className="text-center">
        {naming.name ? (
          <>
            Your Duo is <b className="font-display text-[1.25rem] text-primary-ink">{naming.name}</b>
          </>
        ) : (
          "Your Duo doesn't have a name yet. A name puts you on the campus board."
        )}
      </p>
      {proposal && (
        <div className="rounded-2xl bg-card p-4 text-center ring-1 ring-border">
          {proposal.by === "them" ? (
            <>
              <p>
                {partnerName} wants to call your Duo <b className="text-primary-ink">{proposal.name}</b>.
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2.5">
                <button type="button" disabled={busy} onClick={() => void run(() => onAnswer(true))} className={cn(PILL, "bg-primary text-ink tap disabled:opacity-45")}>
                  Accept
                </button>
                <button type="button" disabled={busy} onClick={() => void run(() => onAnswer(false))} className={QUIET}>
                  Decline
                </button>
              </div>
            </>
          ) : (
            <>
              <p>
                You proposed <b className="text-primary-ink">{proposal.name}</b>. It's your Duo's name once {partnerName} accepts.
              </p>
              <button type="button" disabled={busy} onClick={() => void run(() => onAnswer(false))} className={cn(QUIET, "mt-3")}>
                Take it back
              </button>
            </>
          )}
        </div>
      )}
      <form onSubmit={submit} className="space-y-2.5">
        <label htmlFor="duo-name" className="block text-sm font-medium">
          {proposal?.by === "them" ? "Or suggest another" : naming.name ? "Suggest a new name" : "Suggest a name"}
        </label>
        <input
          id="duo-name"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          maxLength={24}
          autoComplete="off"
          placeholder="Night Owls"
          className="min-h-12 w-full rounded-2xl bg-card px-4 ring-1 ring-inset ring-border"
        />
        <p className="text-[0.79rem] text-muted-foreground">3 to 24 letters, numbers and spaces. Everyone on your campus can see it on the board.</p>
        {problem && (
          <p role="alert" className="text-sm">
            {problem}
          </p>
        )}
        <button type="submit" disabled={busy || draft.trim().length < 3} className={cn(PILL, "bg-primary text-ink tap disabled:opacity-45")}>
          {`Send to ${partnerName}`}
        </button>
      </form>
    </div>
  );
}

/** On the Duo home while the other person's name waits for your answer. */
export function NameProposalCard({
  naming,
  partnerName,
  onAnswer,
}: {
  naming: DuoNaming;
  partnerName: string;
  onAnswer: (accept: boolean) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  if (naming.proposal?.by !== "them") return null;
  const answer = async (accept: boolean) => {
    setBusy(true);
    setProblem(null);
    try {
      await onAnswer(accept);
    } catch (error) {
      setProblem(describeError(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section aria-label="A name for your Duo" className="mx-5 mt-4 rounded-[1.4rem] bg-paper p-4 text-center text-ink card-shadow on-paper">
      <p>
        {partnerName} wants to call your Duo <b className="font-display text-[1.2rem] text-primary-ink">{naming.proposal.name}</b>
      </p>
      {problem && (
        <p role="alert" className="mt-2 text-sm">
          {problem}
        </p>
      )}
      <div className="mt-3 grid grid-cols-2 gap-2.5">
        <button type="button" disabled={busy} onClick={() => void answer(true)} className={cn(PILL, "bg-primary text-ink tap disabled:opacity-45")}>
          Accept
        </button>
        <button type="button" disabled={busy} onClick={() => void answer(false)} className={QUIET}>
          Not this one
        </button>
      </div>
    </section>
  );
}
