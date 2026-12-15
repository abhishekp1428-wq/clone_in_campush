import { AnimatePresence, motion } from "framer-motion";
import { Clock, Crop, ImagePlus, Loader2, RefreshCw, Video } from "lucide-react";
import { useEffect, useId, useRef, useState, type ChangeEvent } from "react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { InlineError } from "@/components/ui/Feedback";
import { CAPTION_MAX, cleanCaption } from "@/lib/campus";
import { useClientConfig } from "@/hooks/useClientConfig";
import { POST_RATIO, type CropRect } from "@/lib/crop";
import type { TextOverlay } from "@/lib/overlay";
import { cropPhoto, PhotoPrepError, preparePhoto } from "@/lib/image";
import { SPRING } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { campusService, mediaService, type CampusPost, type CampusSong } from "@/services";
import { describeError, isApiError } from "@/services/api";
import { PhotoUploadError } from "@/services/media/MediaService";
import { CampusSongPicker } from "./CampusSongPicker";
import { PhotoCropper } from "./PhotoCropper";

/** Where the photo is: being sent and checked, ready to post, or refused. */
type Photo =
  | { state: "none" }
  | { state: "working"; preview: string }
  | { state: "ready"; preview: string; assetId: string }
  | { state: "failed"; preview: string | null; message: string };

/**
 * What to say about something the server would not take.
 *
 * The noun matters: telling somebody whose forty-second clip was refused
 * that "we couldn't use that photo" leaves them with nothing to do about
 * it. Where there is a fix — trim it, pick another — it is said.
 */
function refused(code: string | undefined, video: boolean, maxSeconds: number): string {
  if (code === "video_too_long") {
    return `That video is longer than ${maxSeconds} seconds. Trim it and try again.`;
  }
  if (code === "video_unreadable" || code === "video_timeout") {
    return "We couldn't read that video. Record it again, or pick another.";
  }
  if (code === "not_allowed") {
    return video
      ? "That video doesn't fit our community guidelines. Try another one."
      : "That photo doesn't fit our community guidelines. Try another one.";
  }
  if (code === "too_large") {
    return video
      ? "That video is too big. Try a shorter one."
      : "That photo is too big. Try one under 25 MB.";
  }
  return video
    ? "We couldn't use that video. Try another."
    : "We couldn't use that photo. Try another.";
}

function uploadProblem(caught: unknown, video: boolean, maxSeconds: number): string {
  // Only photos are prepared on the phone; a video is sent as it was shot.
  if (caught instanceof PhotoPrepError) {
    return caught.reason === "too-large"
      ? "That photo is too big. Try one under 25 MB."
      : "That file isn't a photo we can use. Try a JPG, PNG or WebP.";
  }
  if (caught instanceof PhotoUploadError) {
    if (caught.reason === "rejected") return refused(caught.code, video, maxSeconds);
    if (caught.reason === "limit") return "You've shared a lot today. Try again later.";
    if (caught.reason === "timeout") {
      return video
        ? "That video is taking longer than usual. Try again."
        : "The photo is taking longer than usual. Try again.";
    }
  }
  // The server refusing it outright (video switched off, say) says why in
  // words meant for a student, so those are the words to show.
  if (isApiError(caught) && caught.code.startsWith("video_")) return describeError(caught);
  return "That didn't upload. Check your connection and try again.";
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
  const [song, setSong] = useState<Extract<CampusSong, { source: "itunes" }> | null>(null);
  const [isVideo, setIsVideo] = useState(false);
  // The server decides whether it will take a video at all, so the picker
  // never offers something that would be refused on arrival.
  const config = useClientConfig();
  const videoAllowed = config?.videoPosts ?? false;
  const videoMaxSeconds = config?.videoMaxSeconds ?? 30;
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
    setSong(null);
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

  /** Uploads whatever `prepare` makes, in place of any earlier upload.
   *
   * `video` is passed rather than read from state: the caller has only just
   * set it, and a re-render has not happened yet, so the state this closes
   * over is still the previous pick's.
   */
  const send = async (prepare: () => Promise<Blob>, video: boolean) => {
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
      setPhoto({
        state: "failed",
        preview: shown,
        message: uploadProblem(caught, video, videoMaxSeconds),
      });
    }
  };

  const pick = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    // A video is sent as it was recorded: the server re-encodes it to
    // something the campus can afford to load, and there is nothing useful
    // the phone can do to it first. Cropping and words are for photos.
    if (file.type.startsWith("video/")) {
      picked.current = null;
      setIsVideo(true);
      await send(async () => file, true);
      return;
    }
    setIsVideo(false);
    await send(async () => {
      const prepared = await preparePhoto(file);
      picked.current = prepared;
      return prepared;
    }, false);
  };

  const applyCrop = async (crop: CropRect, overlays: readonly TextOverlay[]) => {
    setCropping(false);
    const whole = picked.current;
    // Any words the student wrote are drawn into the JPEG here, so what is
    // uploaded is one ordinary photo.
    if (whole) await send(() => cropPhoto(whole, crop, overlays), false);
  };

  const share = async () => {
    if (photo.state !== "ready" || over) return;
    setPosting(true);
    setProblem(null);
    try {
      const post = await campusService.post(
        photo.assetId,
        cleanCaption(caption),
        undefined,
        song ? { source: song.source, id: song.id } : undefined,
      );
      // Posted: the photo belongs to the post now, so nothing to discard.
      picked.current = null;
      setPhoto({ state: "none" });
      setCaption("");
      setSong(null);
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
        accept={videoAllowed ? "image/*,video/mp4,video/quicktime" : "image/*"}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        data-testid="campus-photo-input"
        onChange={(event) => void pick(event)}
      />

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={chooser}
          disabled={posting}
          className="flex min-h-11 items-center gap-2 rounded-full bg-muted px-4 text-sm font-semibold tap"
        >
          <ImagePlus className="h-4 w-4" aria-hidden />
          {photo.state === "ready" ? "Change photo" : "Photo"}
        </button>
        <CampusSongPicker
          chosen={song}
          onChoose={(selected) => setSong(selected?.source === "itunes" ? selected : null)}
        />
      </div>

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
            {/* A video has to be played to be looked at: an <img> pointed at
                one shows a broken picture, which is the worst possible answer
                to "did my video arrive?". Shown at the feed's shape either
                way, so this is what gets posted. */}
            {isVideo ? (
              <video
                src={preview}
                aria-label="The video you're about to post"
                autoPlay
                muted
                loop
                playsInline
                className={cn(
                  "h-full w-full object-cover transition-[filter,opacity] duration-300",
                  photo.state === "working" && "opacity-80 saturate-50",
                )}
              />
            ) : (
              <img
                src={preview}
                alt="The photo you're about to post"
                className={cn(
                  "h-full w-full object-cover transition-[filter,opacity] duration-300",
                  photo.state === "working" && "opacity-80 saturate-50",
                )}
              />
            )}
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
              {/* Cropping and words are for photos: a video is sent as it was
                  recorded, and the server reshapes it. */}
              {isVideo ? (
                <span className="glass flex min-h-9 items-center gap-1.5 rounded-full px-3 text-xs font-semibold">
                  <Video className="h-3.5 w-3.5" aria-hidden /> Video
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setCropping(true)}
                  disabled={posting || picked.current === null}
                  className="glass flex min-h-9 items-center gap-1.5 rounded-full px-3 text-xs font-semibold tap"
                >
                  <Crop className="h-3.5 w-3.5" aria-hidden /> Crop
                </button>
              )}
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
            className="flex aspect-4/3 w-full flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-border bg-card text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
          >
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-primary/12 text-primary-ink">
              <ImagePlus className="h-6 w-6" aria-hidden />
            </span>
            <span className="text-sm font-semibold text-foreground">
              {videoAllowed ? "Choose a photo or video" : "Choose a photo"}
            </span>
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
        className="mt-1.5 w-full resize-none rounded-2xl border border-border bg-card px-4 py-3 text-[0.95rem] leading-snug outline-hidden transition-colors placeholder:text-muted-foreground/70 focus:border-foreground"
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
