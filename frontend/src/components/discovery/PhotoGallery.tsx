import { animate, motion, useMotionValue, useReducedMotion, type PanInfo } from "framer-motion";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { Photo } from "@/components/ui/Photo";
import { SPRING } from "@/lib/motion";
import { cn } from "@/lib/utils";

/** Drag distance, as a share of the width, that moves to the next photo. */
const SWIPE_SHARE = 0.18;
/** A quick flick moves on regardless of distance. */
const SWIPE_VELOCITY = 400;
/** Share of the finger's travel the strip follows past either end. */
const RUBBER_BAND = 0.18;

interface PhotoGalleryProps {
  photos: readonly string[];
  name: string;
  className?: string;
}

/**
 * The profile photo gallery: a real carousel. The strip follows the finger 1:1,
 * springs to the next photo on release (or back if the swipe was short), and
 * rubber-bands at either end. Tapping the sides and the arrow buttons move it too.
 */
export function PhotoGallery({ photos, name, className }: PhotoGalleryProps) {
  const reduce = useReducedMotion();
  const frameRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const x = useMotionValue(0);
  const dragged = useRef(false);
  const indexRef = useRef(0);
  const count = photos.length;
  const frameWidth = () => frameRef.current?.clientWidth ?? 0;

  // Keep the current photo aligned if the frame is resized. No React state:
  // measuring must never cost an extra render while the sheet is opening.
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const observer = new ResizeObserver(() => x.set(-indexRef.current * frame.clientWidth));
    observer.observe(frame);
    return () => observer.disconnect();
  }, [x]);

  const goTo = (next: number) => {
    const clamped = Math.min(count - 1, Math.max(0, next));
    indexRef.current = clamped;
    setIndex(clamped);
    animate(x, -clamped * frameWidth(), reduce ? { duration: 0 } : SPRING.sheet);
  };

  // Pan events drive the strip directly (no framer `drag`, whose layout
  // projection re-measures the page on every re-render).
  const panFrom = useRef(0);
  /** Decided on the first movement: horizontal swipes page, vertical ones are left to scrolling. */
  const axis = useRef<"x" | "y" | null>(null);
  const handlePanStart = () => {
    dragged.current = true;
    axis.current = null;
    x.stop();
    panFrom.current = x.get();
  };
  const handlePan = (_event: unknown, info: PanInfo) => {
    if (axis.current === null) {
      axis.current = Math.abs(info.offset.x) >= Math.abs(info.offset.y) ? "x" : "y";
    }
    if (axis.current === "y") return;
    const min = -(count - 1) * frameWidth();
    const raw = panFrom.current + info.offset.x;
    // Rubber-band past either end.
    const banded = raw > 0 ? raw * RUBBER_BAND : raw < min ? min + (raw - min) * RUBBER_BAND : raw;
    x.set(banded);
  };

  const handleDragEnd = (_event: unknown, info: PanInfo) => {
    const { offset, velocity } = info;
    const width = frameWidth();
    if (axis.current === "y") goTo(index);
    else if (offset.x < -width * SWIPE_SHARE || velocity.x < -SWIPE_VELOCITY) goTo(index + 1);
    else if (offset.x > width * SWIPE_SHARE || velocity.x > SWIPE_VELOCITY) goTo(index - 1);
    else goTo(index);
    // The click that ends a drag shouldn't also count as a tap.
    window.setTimeout(() => {
      dragged.current = false;
    }, 80);
  };

  const handleTap = (event: MouseEvent<HTMLDivElement>) => {
    if (dragged.current || count < 2) return;
    const rect = event.currentTarget.getBoundingClientRect();
    goTo(index + ((event.clientX - rect.left) / rect.width < 0.4 ? -1 : 1));
  };

  return (
    <div
      ref={frameRef}
      className={cn("relative overflow-hidden bg-foreground", className)}
      role="region"
      aria-roledescription="carousel"
      aria-label={`${name}'s photos`}
    >
      <motion.div
        className={cn("absolute inset-y-0 left-0 flex", count > 1 && "cursor-grab active:cursor-grabbing")}
        // Horizontal swipes move the photos; vertical ones still scroll the profile.
        style={{ x, width: `${count * 100}%`, willChange: "transform", touchAction: "pan-y" }}
        onPanStart={count > 1 ? handlePanStart : undefined}
        onPan={count > 1 ? handlePan : undefined}
        onPanEnd={count > 1 ? handleDragEnd : undefined}
        onClick={handleTap}
      >
        {photos.map((src, i) => (
          <div key={src} className="h-full shrink-0" style={{ width: `${100 / count}%` }}>
            <Photo
              src={src}
              alt={i === index ? `${name}, photo ${i + 1} of ${count}` : ""}
              aria-hidden={i !== index}
              loading="eager"
              frameClassName="h-full w-full"
            />
          </div>
        ))}
      </motion.div>
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/35 via-transparent to-transparent" />

      {count > 1 && (
        <>
          <div className="pointer-events-none absolute inset-x-4 top-[max(0.75rem,env(safe-area-inset-top))] flex gap-1.5">
            {photos.map((src, i) => (
              <span key={src} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/30">
                <span
                  className={cn(
                    "block h-full w-full origin-left rounded-full bg-white transition-transform duration-300",
                    i === index ? "scale-x-100" : "scale-x-0",
                  )}
                />
              </span>
            ))}
          </div>
          <button
            type="button"
            onClick={() => goTo(index - 1)}
            disabled={index === 0}
            aria-label="Previous photo"
            className="absolute left-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/35 text-white opacity-0 transition-opacity focus-visible:opacity-100 disabled:hidden [@media(hover:hover)]:hover:opacity-100"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => goTo(index + 1)}
            disabled={index === count - 1}
            aria-label="Next photo"
            className="absolute right-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/35 text-white opacity-0 transition-opacity focus-visible:opacity-100 disabled:hidden [@media(hover:hover)]:hover:opacity-100"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
          <span className="sr-only" aria-live="polite">
            Photo {index + 1} of {count}
          </span>
        </>
      )}
    </div>
  );
}
