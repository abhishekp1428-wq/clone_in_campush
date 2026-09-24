import { AnimatePresence, motion } from "framer-motion";
import { ImagePlus, Loader2, Sparkles, X } from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { SafeImage } from "@/components/ui/SafeImage";
import { PHOTO_LIMITS } from "@/config/onboarding";
import { generatedDemoPhoto } from "@/data/demoPhotos";
import { swapItems } from "@/lib/array";
import { PhotoPrepError, preparePhoto, type PhotoPrepFailure } from "@/lib/image";
import { SPRING } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { photoStore } from "@/services";

interface PhotoGridProps {
  photos: string[];
  onChange: (photos: string[]) => void;
  /** Demo photos "Add a demo photo" picks from, in order, before generating new ones. */
  pool: readonly string[];
  className?: string;
}

const PREP_ERRORS: Record<PhotoPrepFailure, string> = {
  "not-image": "That file isn't a photo. Try a JPG, PNG or WebP.",
  "too-large": "That photo is too big. Try one under 25 MB.",
  unreadable: "We couldn't open that photo. Try a JPG, PNG or WebP.",
};
const NO_ROOM = "There's no room left on this device for photos. Remove one and try again.";

const MOVE_BUTTON =
  "flex h-7 w-7 items-center justify-center rounded-full bg-black/50 text-[0.7rem] text-white";

// Photos for a profile: upload from the device (or add a demo photo), remove,
// reorder. The first photo is always the main profile photo.
export function PhotoGrid({ photos, onChange, pool, className }: PhotoGridProps) {
  const input = useRef<HTMLInputElement>(null);
  // Uploads finish one by one after awaits, so read the latest list, not a stale prop.
  const latest = useRef(photos);
  useEffect(() => {
    latest.current = photos;
  }, [photos]);
  const [pending, setPending] = useState(0);
  const [error, setError] = useState("");
  const room = PHOTO_LIMITS.max - photos.length - pending;

  const remove = (index: number) => onChange(photos.filter((_, i) => i !== index));
  const move = (index: number, offset: -1 | 1) =>
    onChange(swapItems(photos, index, index + offset));

  const addDemo = () => {
    setError("");
    const next = pool.find((src) => !photos.includes(src)) ?? generatedDemoPhoto();
    onChange([...photos, next]);
  };

  const upload = async (files: File[]) => {
    const batch = files.slice(0, Math.max(0, room));
    if (batch.length === 0) return;
    setError("");
    setPending(batch.length);
    const added: string[] = [];
    let problem = "";
    // One at a time: decoding several full-size photos at once can exhaust a phone's memory.
    for (const file of batch) {
      try {
        const reference = photoStore.save(await preparePhoto(file));
        if (reference) {
          added.push(reference);
          const current = latest.current;
          const fresh = added.filter((item) => !current.includes(item));
          onChange([...current, ...fresh].slice(0, PHOTO_LIMITS.max));
        } else {
          problem = NO_ROOM;
        }
      } catch (caught) {
        problem =
          caught instanceof PhotoPrepError ? PREP_ERRORS[caught.reason] : PREP_ERRORS.unreadable;
      }
      setPending((count) => count - 1);
    }
    if (!problem && files.length > batch.length) {
      problem = `Only ${PHOTO_LIMITS.max} photos fit, so we added the first ${batch.length}.`;
    }
    setError(problem);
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
          {photos.map((src, i) => (
            <motion.div
              key={src}
              layout
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.8, transition: { duration: 0.18 } }}
              transition={SPRING.card}
              className="relative aspect-[3/4] overflow-hidden rounded-xl bg-muted ring-1 ring-border"
            >
              <SafeImage src={src} alt={`Photo ${i + 1}`} className="h-full w-full object-cover" />
              {/* A cream veil lifts off, like a print developing. */}
              <span
                aria-hidden
                className="pointer-events-none absolute inset-0 animate-develop bg-[hsl(36_60%_97%)]"
              />
              {i === 0 && (
                <span className="absolute left-1 top-1 rounded-full bg-foreground/85 px-2 py-0.5 text-[0.6rem] font-semibold text-background">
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
          {Array.from({ length: pending }, (_, i) => (
            <motion.div
              key={`pending-${i}`}
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, transition: { duration: 0.15 } }}
              transition={SPRING.card}
              className="shimmer relative flex aspect-[3/4] items-center justify-center rounded-xl"
              role="status"
              aria-label="Adding photo"
            >
              <Loader2 className="relative h-5 w-5 animate-spin text-muted-foreground" aria-hidden />
            </motion.div>
          ))}
        </AnimatePresence>
        {room > 0 && (
          <motion.button
            type="button"
            onClick={() => input.current?.click()}
            whileTap={{ scale: 0.96 }}
            aria-label="Upload photos from your device"
            className="group flex aspect-[3/4] flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border bg-card/50 text-muted-foreground transition-colors duration-200 hover:border-foreground/30 hover:text-foreground"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-foreground text-background shadow-sm transition-transform duration-300 group-hover:scale-105">
              <ImagePlus className="h-[1.1rem] w-[1.1rem]" aria-hidden />
            </span>
            <span className="text-[0.72rem] font-semibold text-foreground/80">Upload</span>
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

      {room > 0 && (
        <button
          type="button"
          onClick={addDemo}
          className="mt-3 inline-flex min-h-9 items-center gap-1.5 rounded-full text-xs font-semibold text-primary-ink transition-opacity hover:opacity-80"
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden />
          No photos handy? Add a demo photo
        </button>
      )}
    </div>
  );
}
