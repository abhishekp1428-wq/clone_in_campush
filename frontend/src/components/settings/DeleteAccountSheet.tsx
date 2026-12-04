import { Loader2 } from "lucide-react";
import { useState } from "react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { describeError } from "@/services/api";

const WORD = "DELETE";

interface DeleteAccountSheetProps {
  open: boolean;
  onClose: () => void;
  /** Deletes the account; resolves once the server has done it. */
  onDelete: (confirm: string) => Promise<void>;
}

/**
 * Deleting the account, said plainly before it happens: it disappears at once,
 * is kept for 30 days in case they change their mind (logging in brings it all
 * back), then is erased; what the law makes us keep. Typing the word is the
 * confirmation; nothing happens on a tap alone.
 */
export function DeleteAccountSheet({ open, onClose, onDelete }: DeleteAccountSheetProps) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const ready = typed.trim().toUpperCase() === WORD;

  const close = () => {
    if (busy) return;
    setTyped("");
    setProblem(null);
    onClose();
  };

  const remove = async () => {
    if (!ready || busy) return;
    setBusy(true);
    setProblem(null);
    try {
      await onDelete(typed.trim());
    } catch (error) {
      setProblem(describeError(error));
      setBusy(false);
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={close}
      title="Delete your account?"
      footer={
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => void remove()}
            disabled={!ready || busy}
            className="flex min-h-12 items-center justify-center gap-2 rounded-full bg-destructive text-sm font-semibold text-white transition disabled:opacity-50 tap"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            Delete my account
          </button>
          <button
            type="button"
            onClick={close}
            disabled={busy}
            className="min-h-12 rounded-full text-sm font-semibold text-foreground/80 ring-1 ring-border transition hover:bg-muted tap"
          >
            Keep my account
          </button>
        </div>
      }
    >
      <div className="space-y-3 text-sm">
        <p>
          Your account disappears at once: nobody can find you, and your matches see
          &ldquo;Deleted account&rdquo;. Everything stays saved for 30 days in case you change your
          mind. Log in again before then and it all comes back as it was.
        </p>
        <p>
          After 30 days your profile and photos, likes, matches and Duos with their messages,
          Campus posts, card details and bonus swaps are erased for good. That can't be undone.
        </p>
        <p className="text-muted-foreground">
          A plan you paid for ends with your account and isn't refunded. We keep the payment
          records, without your name, because the law requires it. Once it's erased, this address
          can join again as a new account.
        </p>
        <label className="block pt-1">
          <span className="text-xs font-semibold">Type {WORD} to confirm</span>
          <input
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            disabled={busy}
            className="mt-1.5 min-h-12 w-full rounded-2xl bg-card px-4 font-mono text-base tracking-[0.12em] ring-1 ring-border focus:outline-hidden focus:ring-2 focus:ring-destructive"
          />
        </label>
        {problem && (
          <p role="alert" className="text-sm text-destructive">
            {problem}
          </p>
        )}
      </div>
    </BottomSheet>
  );
}
