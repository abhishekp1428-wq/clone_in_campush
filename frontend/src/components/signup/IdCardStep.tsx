import { motion } from "framer-motion";
import { Camera, IdCard, Library, Loader2, RefreshCw, ShieldCheck } from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { DobFields, type DobValue } from "@/components/onboarding/DobFields";
import { InlineError } from "@/components/ui/Feedback";
import { isoDate } from "@/lib/dob";
import { PhotoPrepError, prepareCardPhoto, toBase64 } from "@/lib/image";
import { SPRING } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { idCheckService } from "@/services";
import { describeError, isApiError } from "@/services/api";
import type { IdCardKind } from "@/services/idcheck/IdCheckService";

const CARDS: readonly { kind: IdCardKind; label: string; icon: typeof IdCard; hint: string }[] = [
  { kind: "college_id", label: "College ID", icon: IdCard, hint: "The card the college issued you" },
  { kind: "library_card", label: "Library card", icon: Library, hint: "If that's what you carry" },
];

type Photo =
  | { state: "none" }
  | { state: "ready"; preview: string; blob: Blob }
  | { state: "failed"; message: string };

/** What the card check answered, when it wasn't a yes. */
interface Refusal {
  message: string;
}

const EMPTY_DOB: DobValue = { day: "", month: "", year: "" };

function prepProblem(caught: unknown): string {
  if (caught instanceof PhotoPrepError && caught.reason === "too-large") {
    return "That photo is too big. Take it again with the camera.";
  }
  return "That photo couldn't be used. Take it again with the camera.";
}

interface IdCardStepProps {
  onDone: () => void;
  /** The server needs a fresh live check first (it was never done, or it lapsed). */
  onNeedsLiveCheck?: () => void;
}

/**
 * Proving which student. The live check already proved a real person is there;
 * the card says who.
 *
 * The card is read by the server the moment it's sent, and the answer comes
 * back at once: approved, or what to fix and a retake. Nobody waits on a
 * person. It is explicit about what happens to the picture and the details on
 * it, because a card carries a name, a roll number and phone numbers.
 */
export function IdCardStep({ onDone, onNeedsLiveCheck }: IdCardStepProps) {
  const [kind, setKind] = useState<IdCardKind | null>(null);
  const [dob, setDob] = useState<DobValue>(EMPTY_DOB);
  const [photo, setPhoto] = useState<Photo>({ state: "none" });
  const [preparing, setPreparing] = useState(false);
  const [sending, setSending] = useState(false);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const preview = photo.state === "ready" ? photo.preview : null;
  useEffect(() => {
    if (!preview) return;
    return () => URL.revokeObjectURL(preview);
  }, [preview]);

  const typedDob = isoDate(dob);
  const needsDob = kind === "library_card";
  const canSend =
    kind !== null && photo.state === "ready" && (!needsDob || typedDob !== null) && !sending;

  const takePhoto = () => {
    setRefusal(null);
    setProblem(null);
    inputRef.current?.click();
  };

  const pick = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setPreparing(true);
    try {
      const blob = await prepareCardPhoto(file);
      setPhoto({ state: "ready", preview: URL.createObjectURL(blob), blob });
    } catch (caught) {
      setPhoto({ state: "failed", message: prepProblem(caught) });
    } finally {
      setPreparing(false);
    }
  };

  const send = async () => {
    if (!canSend || photo.state !== "ready" || kind === null) return;
    setSending(true);
    setRefusal(null);
    setProblem(null);
    try {
      const answer = await idCheckService.submit(
        kind,
        await toBase64(photo.blob),
        needsDob ? (typedDob ?? undefined) : undefined,
      );
      if (answer.status === "approved") {
        onDone();
        return;
      }
      setRefusal({ message: answer.message ?? "We couldn't accept this card. Take it again." });
      // The photo is spent: a retake starts from the camera.
      setPhoto({ state: "none" });
    } catch (error) {
      if (isApiError(error) && error.code === "id_check_done") {
        onDone();
        return;
      }
      if (isApiError(error) && error.code === "human_verification_required" && onNeedsLiveCheck) {
        onNeedsLiveCheck();
        return;
      }
      setProblem(describeError(error));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex h-full flex-1 flex-col">
      <h1 className="font-display text-[1.75rem] leading-tight">Which card do you have?</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        One photo, so we know you're really a student here. It's checked in seconds.
      </p>

      <div className="mt-5 grid grid-cols-2 gap-2.5">
        {CARDS.map(({ kind: option, label, icon: Icon, hint }) => {
          const picked = kind === option;
          return (
            <motion.button
              key={option}
              type="button"
              onClick={() => {
                setKind(option);
                setRefusal(null);
              }}
              whileTap={{ scale: 0.98 }}
              transition={SPRING.snap}
              aria-pressed={picked}
              className={cn(
                "flex flex-col items-start gap-1.5 rounded-2xl p-4 text-left ring-1 transition-colors",
                picked ? "bg-primary/10 ring-primary" : "bg-card ring-border hover:bg-muted",
              )}
            >
              <Icon
                className={cn("h-5 w-5", picked ? "text-primary-ink" : "text-muted-foreground")}
                aria-hidden
              />
              <span className="text-sm font-semibold">{label}</span>
              <span className="text-[0.77rem] leading-snug text-muted-foreground">{hint}</span>
            </motion.button>
          );
        })}
      </div>

      {needsDob && (
        <div className="mt-5">
          <p className="text-sm font-semibold">Your date of birth</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Library cards don't show it. You need to be 18 or older.
          </p>
          <div className="-mt-5">
            <DobFields value={dob} onChange={setDob} />
          </div>
        </div>
      )}

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        data-testid="id-card-input"
        onChange={(event) => void pick(event)}
      />

      {kind !== null && (
        <>
          {preview ? (
            <div className="relative mt-4 overflow-hidden rounded-2xl bg-muted">
              <img
                src={preview}
                alt="The card you're about to send"
                className={cn("max-h-[34vh] w-full object-cover", sending && "opacity-70")}
              />
              <button
                type="button"
                onClick={takePhoto}
                disabled={sending}
                className="glass absolute right-2.5 top-2.5 flex min-h-9 items-center gap-1.5 rounded-full px-3 text-xs font-semibold tap"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden /> Retake
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={takePhoto}
              disabled={preparing}
              className="mt-4 flex aspect-3/2 w-full flex-col items-center justify-center gap-2.5 rounded-2xl border-2 border-dashed border-border bg-card text-muted-foreground transition-colors hover:border-primary/40"
            >
              {preparing ? (
                <Loader2 className="h-6 w-6 animate-spin" aria-hidden />
              ) : (
                <Camera className="h-6 w-6" aria-hidden />
              )}
              <span className="text-sm font-semibold text-foreground">
                {refusal ? "Take it again" : "Take a photo of the front"}
              </span>
              <span className="px-6 text-center text-xs">
                Lay it flat in good light, fill the frame, no glare on the text
              </span>
            </button>
          )}
          {photo.state === "failed" && <InlineError title={photo.message} className="mt-2.5" />}
        </>
      )}

      {refusal && (
        <p role="alert" className="mt-4 text-center text-sm leading-relaxed">
          <span className="font-semibold text-destructive">Not accepted. </span>
          <span className="text-foreground">{refusal.message}</span>
        </p>
      )}
      {problem && <InlineError title="That didn't send." detail={problem} className="mt-3" />}

      <p className="mt-4 flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary-ink" aria-hidden />
        <span>
          The photo is read automatically and{" "}
          <span className="font-semibold text-foreground">never stored</span>. The details on the
          card are kept encrypted, are never shown in the app, and only the Campus Crush owner can
          see them.
        </span>
      </p>

      <div className="mt-auto pt-5">
        <button
          type="button"
          onClick={() => void send()}
          disabled={!canSend}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-primary text-sm font-semibold text-ink transition-opacity disabled:opacity-40 tap"
        >
          {sending ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Checking your card…
            </>
          ) : (
            "Check my card"
          )}
        </button>
      </div>
    </div>
  );
}
