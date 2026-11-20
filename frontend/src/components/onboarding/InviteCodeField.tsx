import { Check, Loader2 } from "lucide-react";
import { useState } from "react";
import { redeemProblem } from "@/lib/invite";
import { engagementService } from "@/services";

/**
 * "Got a code from a friend?" at the end of sign-up: the moment a new student
 * most likely has one in hand. Folded away until asked for, so it never stands
 * between them and the app. The same field is under Profile → Invite friends
 * for two weeks.
 */
export function InviteCodeField() {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [bonus, setBonus] = useState<number | null>(null);

  if (bonus !== null) {
    return (
      <p className="flex items-center justify-center gap-1.5 text-sm" role="status">
        <Check className="h-4 w-4 text-primary-ink" aria-hidden />
        +{bonus} swaps added. Your friend gets theirs too.
      </p>
    );
  }
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mx-auto block min-h-11 px-3 text-sm font-medium text-primary-ink underline-offset-4 hover:underline tap"
      >
        Got a code from a friend?
      </button>
    );
  }

  const apply = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setProblem(null);
    try {
      setBonus(await engagementService.redeem(code));
    } catch (error) {
      setProblem(redeemProblem(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={apply}>
      <label htmlFor="signup-friend-code" className="sr-only">
        Your friend's code
      </label>
      <div className="flex gap-2">
        <input
          id="signup-friend-code"
          value={code}
          onChange={(event) => setCode(event.target.value.toUpperCase().slice(0, 12))}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          autoFocus
          placeholder="Friend's code"
          className="min-h-12 min-w-0 flex-1 rounded-2xl bg-card px-4 font-mono text-base tracking-[0.12em] ring-1 ring-border focus:outline-hidden focus:ring-2 focus:ring-primary"
        />
        <button
          type="submit"
          disabled={busy || code.trim().length === 0}
          className="flex min-h-12 shrink-0 items-center gap-2 rounded-2xl bg-foreground px-5 text-sm font-semibold text-background transition disabled:opacity-50 tap"
        >
          {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          Apply
        </button>
      </div>
      {problem && (
        <p role="alert" className="mt-2 text-center text-xs text-destructive">
          {problem}
        </p>
      )}
    </form>
  );
}
