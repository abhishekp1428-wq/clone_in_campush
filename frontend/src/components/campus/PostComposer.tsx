import { AnimatePresence, motion } from "framer-motion";
import { Clock, Crop, ImagePlus, Loader2, RefreshCw } from "lucide-react";
import { useEffect, useId, useRef, useState, type ChangeEvent } from "react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { InlineError } from "@/components/ui/Feedback";
import { CAPTION_MAX, cleanCaption } from "@/lib/campus";
import { POST_RATIO, type CropRect } from "@/lib/crop";
import type { TextOverlay } from "@/lib/overlay";
import { cropPhoto, PhotoPrepError, preparePhoto } from "@/lib/image";
import { SPRING } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { campusService, mediaService, type CampusPost } from "@/services";
import { describeError } from "@/services/api";
import { PhotoUploadError } from "@/services/media/MediaService";
import { PhotoCropper } from "./PhotoCropper";

/** Where the photo is: being sent and checked, ready to post, or refused. */
type Photo =
  | { state: "none" }
  | { state: "working"; preview: string }
  | { state: "ready"; preview: string; assetId: string }
  | { state: "failed"; preview: string | null; message: string };

const NOT_ALLOWED = "That photo doesn't fit our community guidelines. Try another one.";

function uploadProblem(caught: unknown): string {
  if (caught instanceof PhotoPrepError) {
    return caught.reason === "too-large"
      ? "That photo is too big. Try one under 25 MB."
      : "That file isn't a photo we can use. Try a JPG, PNG or WebP.";
  }
  if (caught instanceof PhotoUploadError) {
    if (caught.reason === "rejected") {
      return caught.code === "not_allowed" ? NOT_ALLOWED : "We couldn't use that photo. Try another.";
    }
    if (caught.reason === "limit") return "You've shared a lot of photos today. Try again later.";
    if (caught.reason === "timeout") return "The photo is taking longer than usual. Try again.";
  }
  return "The photo didn't upload. Check your connection and try again.";
}

interface PostComposerProps {
  open: boolean;
  onClose: () => void;
  onPosted: (post: CampusPost) => void;
}

/**
 * A new post: one photo and a line about it. The photo uploads and is checked
 * the moment it's picked, so it's usually ready by the time the caption is
 * written. Everyone on campus sees it for a day; then it's gone.
 *
 * The preview is the feed's shape, so what's shown here is what's posted, and
 * Crop chooses what that is. A crop replaces the upload: the crop is what gets
 * checked and stored, and the first upload is discarded.
 */
export function PostComposer({ open, onClose, onPosted }: PostComposerProps) {
  const [photo, setPhoto] = useState<Photo>({ state: "none" });
  const [caption, setCaption] = useState("");
  const [posting, setPosting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [cropping, setCropping] = useState(false);
  // The photo as picked: cropping again starts from all of it.
  const picked = useRef<Blob | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);
  const captionId = useId();
  const length = cleanCaption(caption).length;
  const over = length > CAPTION_MAX;

  // Previews are object URLs: free each one when it's replaced or the sheet goes.
  const preview = photo.state === "none" ? null : photo.preview;
  useEffect(() => {
    if (!preview) return;
    return () => URL.revokeObjectURL(preview);
  }, [preview]);

  const discardUpload = (current: Photo) => {
    abort.current?.abort();
    if (current.state === "ready") void mediaService.discard(current.assetId).catch(() => undefined);
  };

  const reset = () => {
    discardUpload(photo);
    picked.current = null;
    setPhoto({ state: "none" });
    setCaption("");
    setProblem(null);
  };

  const close = () => {
    if (posting) return;
    // Escape over the cropper means leave the cropper, not the post.
    if (cropping) {
      setCropping(false);
      return;
    }
    reset();
    onClose();
  };

  /** Uploads whatever `prepare` makes, in place of any earlier upload. */
  const send = async (prepare: () => Promise<Blob>) => {
    discardUpload(photo);
    setProblem(null);
    const controller = new AbortController();
    abort.current = controller;
    let shown: string | null = null;
    try {
      const prepared = await prepare();
      shown = URL.createObjectURL(prepared);
      setPhoto({ state: "working", preview: shown });
      const uploaded = await mediaService.upload(prepared, controller.signal, "campus_post");
      if (!controller.signal.aborted) {
        setPhoto({ state: "ready", preview: shown, assetId: uploaded.id });
      }
    } catch (caught) {
      if (controller.signal.aborted) return;
      setPhoto({ state: "failed", preview: shown, message: uploadProblem(caught) });
    }
  };

  const pick = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    await send(async () => {
      const prepared = await preparePhoto(file);
      picked.current = prepared;
      return prepared;
    });
  };

  const applyCrop = async (crop: CropRect, overlays: readonly TextOverlay[]) => {
    setCropping(false);
    const whole = picked.current;
    // Any words the student wrote are drawn into the JPEG here, so what is
    // uploaded is one ordinary photo.
    if (whole) await send(() => cropPhoto(whole, crop, overlays));
  };

  const share = async () => {
    if (photo.state !== "ready" || over) return;
    setPosting(true);
    setProblem(null);
    try {
      const post = await campusService.post(photo.assetId, cleanCaption(caption));
      // Posted: the photo belongs to the post now, so nothing to discard.
      picked.current = null;
      setPhoto({ state: "none" });
      setCaption("");
      onPosted(post);
      onClose();
    } catch (error) {
      setProblem(describeError(error));
    } finally {
      setPosting(false);
    }
  };

  const chooser = () => inputRef.current?.click();

  return (
    <>
    <BottomSheet
      open={open}
      onClose={close}
      title="New post"
      footer={
        <button
          type="button"
          onClick={() => void share()}
          disabled={photo.state !== "ready" || posting || over}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-primary text-sm font-semibold text-ink transition-opacity disabled:opacity-40 tap"
        >
          {posting ? (
            "Sharing…"
          ) : photo.state === "working" ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Checking the photo…
            </>
          ) : (
            "Share with campus"
          )}
        </button>
      }
    >
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        data-testid="campus-photo-input"
        onChange={(event) => void pick(event)}
      />

      <AnimatePresence mode="wait" initial={false}>
        {preview ? (
          <motion.div
            key="photo"
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.97 }}
            transition={SPRING.soft}
            className="relative mx-auto h-app-52 max-w-full overflow-hidden rounded-2xl bg-muted"
            style={{ aspectRatio: POST_RATIO }}
          >
            <img
              src={preview}
              alt="The photo you're about to post"
              className={cn(
                "h-full w-full object-cover transition-[filter,opacity] duration-300",
                photo.state === "working" && "opacity-80 saturate-50",
              )}
            />
            {photo.state === "working" && (
              <span className="absolute inset-x-0 bottom-0 h-1 overflow-hidden bg-black/10">
                <motion.span
                  className="block h-full w-1/3 rounded-full bg-primary"
                  animate={{ x: ["-100%", "300%"] }}
                  transition={{ duration: 1.1, repeat: Infinity, ease: "easeInOut" }}
                />
              </span>
            )}
            <div className="absolute inset-x-2.5 top-2.5 flex justify-between gap-2">
              <button
                type="button"
                onClick={() => setCropping(true)}
                disabled={posting || picked.current === null}
                className="glass flex min-h-9 items-center gap-1.5 rounded-full px-3 text-xs font-semibold tap"
              >
                <Crop className="h-3.5 w-3.5" aria-hidden /> Crop
              </button>
              <button
                type="button"
                onClick={chooser}
                disabled={posting}
                className="glass flex min-h-9 items-center gap-1.5 rounded-full px-3 text-xs font-semibold tap"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden /> Change
              </button>
            </div>
          </motion.div>
        ) : (
          <motion.button
            key="empty"
            type="button"
            onClick={chooser}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-border bg-card text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
          >
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-primary/12 text-primary-ink">
              <ImagePlus className="h-6 w-6" aria-hidden />
            </span>
            <span className="text-sm font-semibold text-foreground">Choose a photo</span>
            <span className="text-xs">JPG, PNG or WebP</span>
          </motion.button>
        )}
      </AnimatePresence>

      {photo.state === "failed" && <InlineError title={photo.message} className="mt-2.5" />}

      <label htmlFor={captionId} className="mt-4 block text-xs font-medium text-muted-foreground">
        Caption
      </label>
      <textarea
        id={captionId}
        value={caption}
        onChange={(event) => {
          setCaption(event.target.value);
          setProblem(null);
        }}
        rows={2}
        placeholder="What's happening on campus?"
        className="mt-1.5 w-full resize-none rounded-2xl border border-border bg-card px-4 py-3 text-[0.95rem] leading-snug outline-none transition-colors placeholder:text-muted-foreground/70 focus:border-foreground"
      />
      <div className="mt-1.5 flex items-start justify-between gap-3">
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Clock className="h-3.5 w-3.5 shrink-0 text-primary-ink" aria-hidden />
          Everyone at your college sees it for 24 hours, then it disappears.
        </p>
        <span
          className={cn(
            "shrink-0 text-xs tabular-nums",
            over ? "font-semibold text-destructive" : "text-muted-foreground",
          )}
        >
          {length} / {CAPTION_MAX}
        </span>
      </div>
      {problem && <InlineError title="That didn't post." detail={problem} className="mt-3" />}
    </BottomSheet>
    <PhotoCropper
      source={cropping ? picked.current : null}
      onCancel={() => setCropping(false)}
      onDone={(crop, overlays) => void applyCrop(crop, overlays)}
    />
    </>
  );
}
