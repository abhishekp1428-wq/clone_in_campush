import { motion } from "framer-motion";
import { Camera, IdCard, Library, Loader2, RefreshCw, ShieldCheck } from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { InlineError } from "@/components/ui/Feedback";
import { PhotoPrepError, preparePhoto } from "@/lib/image";
import { SPRING } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { idCheckService, mediaService } from "@/services";
import { describeError } from "@/services/api";
import { PhotoUploadError } from "@/services/media/MediaService";
import type { IdCardKind } from "@/services/idcheck/IdCheckService";

const CARDS: readonly { kind: IdCardKind; label: string; icon: typeof IdCard; hint: string }[] = [
  { kind: "college_id", label: "College ID", icon: IdCard, hint: "The card the college issued you" },
  { kind: "library_card", label: "Library card", icon: Library, hint: "If that's what you carry" },
];

type Photo =
  | { state: "none" }
  | { state: "working"; preview: string }
  | { state: "ready"; preview: string; assetId: string }
  | { state: "failed"; preview: string | null; message: string };

function uploadProblem(caught: unknown): string {
  if (caught instanceof PhotoPrepError) {
    return caught.reason === "too-large"
      ? "That photo is too big. Try one under 25 MB."
      : "That file isn't a photo we can use. Try again.";
  }
  if (caught instanceof PhotoUploadError && caught.reason === "limit") {
    return "You've sent a lot of photos today. Try again later.";
  }
  return "The photo didn't upload. Check your connection and try again.";
}

/**
 * Proving which student. The live check already proved a real person is there;
 * this says who.
 *
 * It is explicit about what happens to the picture, because a card carries a
 * name and a roll number and nobody should have to guess.
 */
export function IdCardStep({ onDone }: { onDone: () => void }) {
  const [kind, setKind] = useState<IdCardKind | null>(null);
  const [photo, setPhoto] = useState<Photo>({ state: "none" });
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);

  const preview = photo.state === "none" ? null : photo.preview;
  useEffect(() => {
    if (!preview) return;
    return () => URL.revokeObjectURL(preview);
  }, [preview]);

  const pick = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    abort.current?.abort();
    setProblem(null);
    const controller = new AbortController();
    abort.current = controller;
    let shown: string | null = null;
    try {
      const prepared = await preparePhoto(file);
      shown = URL.createObjectURL(prepared);
      setPhoto({ state: "working", preview: shown });
      const uploaded = await mediaService.upload(prepared, controller.signal, "id_card");
      if (!controller.signal.aborted) {
        setPhoto({ state: "ready", preview: shown, assetId: uploaded.id });
      }
    } catch (caught) {
      if (controller.signal.aborted) return;
      setPhoto({ state: "failed", preview: shown, message: uploadProblem(caught) });
    }
  };

  const send = async () => {
    if (photo.state !== "ready" || kind === null) return;
    setSending(true);
    setProblem(null);
    try {
      await idCheckService.submit(kind, photo.assetId);
      onDone();
    } catch (error) {
      setProblem(describeError(error));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex h-full flex-1 flex-col">
      <h1 className="font-display text-[1.75rem] leading-tight">Which card do you have?</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        One photo, so we know you're really at your college.
      </p>

      <div className="mt-5 grid grid-cols-2 gap-2.5">
        {CARDS.map(({ kind: option, label, icon: Icon, hint }) => {
          const picked = kind === option;
          return (
            <motion.button
              key={option}
              type="button"
              onClick={() => setKind(option)}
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
              <span className="text-[0.7rem] leading-snug text-muted-foreground">{hint}</span>
            </motion.button>
          );
        })}
      </div>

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
                className={cn(
                  "max-h-[34vh] w-full object-cover transition-opacity",
                  photo.state === "working" && "opacity-70",
                )}
              />
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                disabled={sending}
                className="glass absolute right-2.5 top-2.5 flex min-h-9 items-center gap-1.5 rounded-full px-3 text-xs font-semibold tap"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden /> Retake
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="mt-4 flex aspect-[3/2] w-full flex-col items-center justify-center gap-2.5 rounded-2xl border-2 border-dashed border-border bg-card text-muted-foreground transition-colors hover:border-primary/40"
            >
              <Camera className="h-6 w-6" aria-hidden />
              <span className="text-sm font-semibold text-foreground">Take a photo of it</span>
              <span className="text-xs">Make sure your name is readable</span>
            </button>
          )}
          {photo.state === "failed" && <InlineError title={photo.message} className="mt-2.5" />}
        </>
      )}

      <p className="mt-4 flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary-ink" aria-hidden />
        <span>
          One of our team looks at it, then the photo is{" "}
          <span className="font-semibold text-foreground">deleted</span>. It's never shown to other
          students and never goes on your profile.
        </span>
      </p>

      {problem && <InlineError title="That didn't send." detail={problem} className="mt-3" />}

      <div className="mt-auto pt-5">
        <button
          type="button"
          onClick={() => void send()}
          disabled={photo.state !== "ready" || kind === null || sending}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-foreground text-sm font-semibold text-background transition-opacity disabled:opacity-40 tap"
        >
          {sending ? (
            "Sending…"
          ) : photo.state === "working" ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Checking the photo…
            </>
          ) : (
            "Send it"
          )}
        </button>
      </div>
    </div>
  );
}
