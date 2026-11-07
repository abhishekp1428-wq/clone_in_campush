import { AnimatePresence, motion } from "framer-motion";
import { Minus, Plus } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import {
  clampView,
  coverScale,
  cropRect,
  maxZoom,
  POST_RATIO,
  type CropRect,
  type CropView,
  type Size,
} from "@/lib/crop";
import { EASE_OUT_QUINT } from "@/lib/motion";

const ZOOM_STEP = 0.01;

interface PhotoCropperProps {
  /** The photo as picked, so cropping again starts from all of it. */
  source: Blob | null;
  onCancel: () => void;
  onDone: (crop: CropRect) => void;
}

/**
 * Choosing what a post shows: the photo moves and scales behind a frame the same
 * shape as the feed's, so what's in the frame is exactly what everyone will see.
 * Drag to move; pinch or use the slider to zoom.
 */
export function PhotoCropper({ source, onCancel, onDone }: PhotoCropperProps) {
  return (
    <AnimatePresence>
      {source && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2, ease: EASE_OUT_QUINT }}
          // Over the composer's sheet (z-50), which it was opened from.
          className="fixed inset-0 z-[60] flex flex-col bg-black text-white"
          role="dialog"
          aria-modal="true"
          aria-label="Crop photo"
        >
          <Editor source={source} onCancel={onCancel} onDone={onDone} />
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Editor({
  source,
  onCancel,
  onDone,
}: {
  source: Blob;
  onCancel: () => void;
  onDone: (crop: CropRect) => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [image, setImage] = useState<Size | null>(null);
  const [frame, setFrame] = useState<Size | null>(null);
  const [view, setView] = useState<CropView>({ zoom: 1, x: 0, y: 0 });
  const frameRef = useRef<HTMLDivElement>(null);
  const doneRef = useRef<HTMLButtonElement>(null);
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<number | null>(null);

  useEffect(() => {
    const created = URL.createObjectURL(source);
    setUrl(created);
    return () => URL.revokeObjectURL(created);
  }, [source]);

  useLayoutEffect(() => {
    const box = frameRef.current?.getBoundingClientRect();
    if (box) setFrame({ width: box.width, height: box.height });
  }, []);

  useEffect(() => {
    doneRef.current?.focus({ preventScroll: true });
  }, []);

  const ready = image !== null && frame !== null;
  const scale = ready ? coverScale(image, frame) * view.zoom : 1;
  const furthest = ready ? maxZoom(image, frame) : 1;

  const adjust = (change: (current: CropView) => CropView) => {
    if (ready) setView((current) => clampView(change(current), image, frame));
  };

  const fingerGap = () => {
    const [first, second] = [...fingers.current.values()];
    return first && second ? Math.hypot(first.x - second.x, first.y - second.y) : null;
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    pinch.current = fingerGap();
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const last = fingers.current.get(event.pointerId);
    if (!last) return;
    const dx = event.clientX - last.x;
    const dy = event.clientY - last.y;
    fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (fingers.current.size === 1) {
      adjust((current) => ({ ...current, x: current.x + dx, y: current.y + dy }));
      return;
    }
    const gap = fingerGap();
    if (gap !== null && pinch.current) {
      const ratio = gap / pinch.current;
      adjust((current) => ({ ...current, zoom: current.zoom * ratio }));
    }
    pinch.current = gap;
  };

  const onPointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    fingers.current.delete(event.pointerId);
    pinch.current = fingerGap();
  };

  return (
    <>
      <header className="flex items-center justify-between px-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <button
          type="button"
          onClick={onCancel}
          className="min-h-11 rounded-full px-3 text-sm font-medium tap"
        >
          Cancel
        </button>
        <h2 className="text-sm font-semibold">Crop photo</h2>
        <button
          ref={doneRef}
          type="button"
          disabled={!ready}
          onClick={() => {
            if (ready) onDone(cropRect(view, image, frame));
          }}
          className="min-h-11 rounded-full px-3 text-sm font-semibold text-primary transition-opacity disabled:opacity-40 tap"
        >
          Done
        </button>
      </header>

      <div className="flex min-h-0 flex-1 items-center justify-center">
        <div
          ref={frameRef}
          data-testid="crop-frame"
          className="relative w-[min(100%,calc(var(--app-h)*0.6))] touch-none select-none overflow-hidden bg-white/5"
          style={{ aspectRatio: POST_RATIO }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
        >
          {url && (
            <img
              src={url}
              alt="The photo you're cropping"
              draggable={false}
              onLoad={(event) => {
                const { naturalWidth, naturalHeight } = event.currentTarget;
                setImage({ width: naturalWidth, height: naturalHeight });
              }}
              className="absolute left-1/2 top-1/2 max-w-none"
              style={
                image
                  ? {
                      width: image.width,
                      height: image.height,
                      transform: `translate(-50%, -50%) translate3d(${view.x}px, ${view.y}px, 0) scale(${scale})`,
                    }
                  : { visibility: "hidden" }
              }
            />
          )}
          {/* Thirds, to line things up against. */}
          <span aria-hidden className="pointer-events-none absolute inset-y-0 left-1/3 w-px bg-white/25" />
          <span aria-hidden className="pointer-events-none absolute inset-y-0 left-2/3 w-px bg-white/25" />
          <span aria-hidden className="pointer-events-none absolute inset-x-0 top-1/3 h-px bg-white/25" />
          <span aria-hidden className="pointer-events-none absolute inset-x-0 top-2/3 h-px bg-white/25" />
        </div>
      </div>

      <footer className="px-6 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
        <div className="flex items-center gap-3">
          <Minus className="h-4 w-4 shrink-0 text-white/70" aria-hidden />
          <input
            type="range"
            min={1}
            max={furthest}
            step={ZOOM_STEP}
            value={view.zoom}
            disabled={!ready || furthest <= 1}
            onChange={(event) => {
              const zoom = Number(event.target.value);
              adjust((current) => ({ ...current, zoom }));
            }}
            aria-label="Zoom"
            className="min-h-11 w-full accent-primary"
          />
          <Plus className="h-4 w-4 shrink-0 text-white/70" aria-hidden />
        </div>
        <p className="text-center text-xs text-white/70">
          Drag to move, pinch or slide to zoom. This is how it will look in the feed.
        </p>
      </footer>
    </>
  );
}
