import { AnimatePresence, motion } from "framer-motion";
import { ImagePlus, Loader2, RotateCcw, X } from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { SafeImage } from "@/components/ui/SafeImage";
import { PHOTO_LIMITS } from "@/config/onboarding";
import { swapItems } from "@/lib/array";
import { PhotoPrepError, preparePhoto, type PhotoPrepFailure } from "@/lib/image";
import { SPRING } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { mediaService } from "@/services";
import { PhotoUploadError } from "@/services/media/MediaService";
import type { ProfilePhoto } from "@/types";

interface PhotoGridProps {
  photos: readonly ProfilePhoto[];
  /** The processed photos in their new order; the first is the main photo. */
  onChange: (photos: ProfilePhoto[]) => void;
  /** True while a photo is still uploading or processing. */
  onBusyChange?: (busy: boolean) => void;
  className?: string;
}

/** A photo on its way: uploading and processing, or stopped and waiting for a retry. */
type Upload =
  | { key: string; state: "working" }
  | { key: string; state: "failed"; assetId: string };

const PREP_ERRORS: Record<PhotoPrepFailure, string> = {
  "not-image": "That file isn't a photo. Try a JPG, PNG or WebP.",
  "too-large": "That photo is too big. Try one under 25 MB.",
  unreadable: "We couldn't open that photo. Try a JPG, PNG or WebP.",
};
const REJECTED: Readonly<Record<string, string>> = {
  not_allowed: "That photo doesn't fit our community guidelines. Try another one.",
  too_small: "That photo is too small. Try a bigger one.",
  too_large: "That photo is too big. Try one under 25 MB.",
  upload_again: "That photo needs to be chosen again.",
  not_you: "That photo doesn't look like you in your live check. Your photos need to show you.",
};
const UNREADABLE = "We couldn't use that photo. Try a JPG, PNG or WebP.";
const DIDNT_UPLOAD = "A photo didn't upload. Check your connection and try again.";

function problemFor(caught: unknown): string {
  if (caught instanceof PhotoPrepError) return PREP_ERRORS[caught.reason];
  if (!(caught instanceof PhotoUploadError)) return DIDNT_UPLOAD;
  switch (caught.reason) {
    case "rejected":
      return REJECTED[caught.code] ?? UNREADABLE;
    case "failed":
      return "A photo didn't finish processing. Tap Retry to try again.";
    case "limit":
      return "You've added a lot of photos today. Try again later.";
    case "timeout":
      return "A photo is taking longer than usual. Try it again in a moment.";
    case "upload":
      return DIDNT_UPLOAD;
  }
}

const isAborted = (caught: unknown) =>
  caught instanceof PhotoUploadError && caught.code === "aborted";

let uploadCount = 0;
const nextKey = () => `upload-${++uploadCount}`;

const MOVE_BUTTON =
  "flex h-7 w-7 items-center justify-center rounded-full bg-black/50 text-[0.77rem] text-white";

// Photos for a profile: upload from the device, remove, reorder. The first
// photo is always the main profile photo. Each upload goes to the server and
// joins the grid once it has been checked and processed.
export function PhotoGrid({ photos, onChange, onBusyChange, className }: PhotoGridProps) {
  const input = useRef<HTMLInputElement>(null);
  // Uploads finish one by one after awaits, so read the latest list, not a stale prop.
  const latest = useRef(photos);
  useEffect(() => {
    latest.current = photos;
  }, [photos]);
  // Leaving the screen stops whatever is still uploading.
  const abort = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    abort.current = controller;
    return () => controller.abort();
  }, []);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [error, setError] = useState("");
  const room = PHOTO_LIMITS.max - photos.length - uploads.length;
  const busy = uploads.some((upload) => upload.state === "working");

  useEffect(() => {
    onBusyChange?.(busy);
  }, [busy, onBusyChange]);

  const remove = (index: number) => onChange(photos.filter((_, i) => i !== index));
  const move = (index: number, offset: -1 | 1) =>
    onChange(swapItems([...photos], index, index + offset));

  const settle = (key: string, photo: ProfilePhoto) => {
    setUploads((list) => list.filter((upload) => upload.key !== key));
    const current = latest.current;
    if (!current.some((item) => item.id === photo.id)) {
      onChange([...current, photo].slice(0, PHOTO_LIMITS.max));
    }
  };

  /** Records how an upload ended; returns the message to show, if any. */
  const fail = (key: string, caught: unknown): string => {
    if (caught instanceof PhotoUploadError && caught.reason === "failed" && caught.assetId) {
      const assetId = caught.assetId;
      setUploads((list) =>
        list.map((upload) => (upload.key === key ? { key, state: "failed", assetId } : upload)),
      );
    } else {
      setUploads((list) => list.filter((upload) => upload.key !== key));
    }
    return isAborted(caught) ? "" : problemFor(caught);
  };

  const upload = async (files: File[]) => {
    const batch = files.slice(0, Math.max(0, room));
    if (batch.length === 0) return;
    setError("");
    const keys = batch.map(nextKey);
    setUploads((list) => [...list, ...keys.map((key) => ({ key, state: "working" as const }))]);
    let problem = "";
    // One at a time: decoding several full-size photos at once can exhaust a phone's memory.
    for (const [index, file] of batch.entries()) {
      const key = keys[index] ?? nextKey();
      try {
        const prepared = await preparePhoto(file);
        settle(key, await mediaService.upload(prepared, abort.current?.signal));
      } catch (caught) {
        problem = fail(key, caught) || problem;
      }
    }
    if (!problem && files.length > batch.length) {
      problem = `Only ${PHOTO_LIMITS.max} photos fit, so we added the first ${batch.length}.`;
    }
    setError(problem);
  };

  const retry = async (key: string, assetId: string) => {
    setError("");
    setUploads((list) =>
      list.map((item) => (item.key === key ? { key, state: "working" } : item)),
    );
    try {
      settle(key, await mediaService.retry(assetId, abort.current?.signal));
    } catch (caught) {
      setError(fail(key, caught));
    }
  };

  const dismiss = (key: string, assetId: string) => {
    setUploads((list) => list.filter((item) => item.key !== key));
    void mediaService.discard(assetId).catch(() => undefined);
  };

  const onPick = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    // Picking the same photo again should still count as a change.
    event.target.value = "";
    void upload(files);
  };

  return (
    <div className={cn("mt-6", className)}>
      <div className="grid grid-cols-3 gap-2.5">
        <AnimatePresence initial={false}>
          {photos.map((photo, i) => (
            <motion.div
              key={photo.id}
              layout
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.8, transition: { duration: 0.18 } }}
              transition={SPRING.card}
              className="relative aspect-3/4 overflow-hidden rounded-xl bg-muted ring-1 ring-border"
            >
              <SafeImage src={photo.url} alt={`Photo ${i + 1}`} className="h-full w-full object-cover" />
              {/* A paper veil lifts off, like a print developing. */}
              <span
                aria-hidden
                className="pointer-events-none absolute inset-0 animate-develop bg-paper"
              />
              {i === 0 && (
                <span className="absolute left-1 top-1 rounded-full bg-ink/85 px-2 py-0.5 text-[0.75rem] font-semibold text-paper">
                  Main
                </span>
              )}
              <button
                type="button"
                onClick={() => remove(i)}
                aria-label={`Remove photo ${i + 1}`}
                className="absolute right-1 top-1 flex h-7 w-7 items-center justify-center rounded-full bg-black/50 text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
              {i > 0 && (
                <button
                  type="button"
                  onClick={() => move(i, -1)}
                  aria-label={`Move photo ${i + 1} earlier`}
                  className={cn(MOVE_BUTTON, "absolute bottom-1 left-1")}
                >
                  ←
                </button>
              )}
              {i < photos.length - 1 && (
                <button
                  type="button"
                  onClick={() => move(i, 1)}
                  aria-label={`Move photo ${i + 1} later`}
                  className={cn(MOVE_BUTTON, "absolute bottom-1 right-1")}
                >
                  →
                </button>
              )}
            </motion.div>
          ))}
          {uploads.map((item) =>
            item.state === "working" ? (
              <motion.div
                key={item.key}
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, transition: { duration: 0.15 } }}
                transition={SPRING.card}
                className="shimmer relative flex aspect-3/4 items-center justify-center rounded-xl"
                role="status"
                aria-label="Adding photo"
              >
                <Loader2 className="relative h-5 w-5 animate-spin text-muted-foreground" aria-hidden />
              </motion.div>
            ) : (
              <motion.div
                key={item.key}
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, transition: { duration: 0.15 } }}
                transition={SPRING.card}
                className="relative flex aspect-3/4 flex-col items-center justify-center gap-2 rounded-xl bg-muted px-2 text-center ring-1 ring-border"
              >
                <span className="text-[0.75rem] font-medium text-muted-foreground">
                  Didn't finish
                </span>
                <button
                  type="button"
                  onClick={() => void retry(item.key, item.assetId)}
                  className="inline-flex min-h-8 items-center gap-1 rounded-full bg-foreground px-3 text-[0.77rem] font-semibold text-background"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden />
                  Retry
                </button>
                <button
                  type="button"
                  onClick={() => dismiss(item.key, item.assetId)}
                  aria-label="Remove the photo that didn't finish"
                  className="absolute right-1 top-1 flex h-7 w-7 items-center justify-center rounded-full bg-black/50 text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </motion.div>
            ),
          )}
        </AnimatePresence>
        {room > 0 && (
          <motion.button
            type="button"
            onClick={() => input.current?.click()}
            whileTap={{ scale: 0.96 }}
            aria-label="Upload photos from your device"
            className="group flex aspect-3/4 flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border bg-card/50 text-muted-foreground transition-colors duration-200 hover:border-foreground/30 hover:text-foreground"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-foreground text-background shadow-xs transition-transform duration-300 group-hover:scale-105">
              <ImagePlus className="h-[1.1rem] w-[1.1rem]" aria-hidden />
            </span>
            <span className="text-[0.79rem] font-semibold text-foreground/80">Upload</span>
          </motion.button>
        )}
      </div>

      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={onPick}
        aria-hidden
        tabIndex={-1}
        data-testid="photo-input"
      />

      <AnimatePresence>
        {error && (
          <motion.p
            key={error}
            role="alert"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="mt-3 text-xs font-medium text-destructive"
          >
            {error}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}
