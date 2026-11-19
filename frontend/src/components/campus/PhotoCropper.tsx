import { AnimatePresence, motion } from "framer-motion";
import { Minus, Plus, Trash2, Type } from "lucide-react";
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
import { cn } from "@/lib/utils";
import {
  clampOverlay,
  MAX_OVERLAY_CHARS,
  MAX_OVERLAYS,
  NEW_OVERLAY,
  type TextOverlay,
} from "@/lib/overlay";

const ZOOM_STEP = 0.01;

interface PhotoCropperProps {
  /** The photo as picked, so cropping again starts from all of it. */
  source: Blob | null;
  onCancel: () => void;
  onDone: (crop: CropRect, overlays: readonly TextOverlay[]) => void;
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
          className="fixed inset-0 z-60 flex flex-col bg-black text-white"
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
  onDone: (crop: CropRect, overlays: readonly TextOverlay[]) => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [image, setImage] = useState<Size | null>(null);
  const [frame, setFrame] = useState<Size | null>(null);
  const [view, setView] = useState<CropView>({ zoom: 1, x: 0, y: 0 });
  const frameRef = useRef<HTMLDivElement>(null);
  const doneRef = useRef<HTMLButtonElement>(null);
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<number | null>(null);
  // Words written on the photo. They are burned into the JPEG on the way out,
  // so the server stores one ordinary picture and knows nothing about them.
  const [overlays, setOverlays] = useState<TextOverlay[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const dragging = useRef<string | null>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const editing = overlays.find((o) => o.id === editingId) ?? null;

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

  // The sheet opens in order to be typed into, so it takes the caret with it.
  useEffect(() => {
    if (editingId) textRef.current?.focus({ preventScroll: true });
  }, [editingId]);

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

  const addText = () => {
    if (overlays.length >= MAX_OVERLAYS) return;
    const created: TextOverlay = { id: crypto.randomUUID(), text: "", ...NEW_OVERLAY };
    setOverlays((current) => [...current, created]);
    setEditingId(created.id);
  };

  const change = (id: string, patch: Partial<TextOverlay>) =>
    setOverlays((current) =>
      current.map((o) => (o.id === id ? clampOverlay({ ...o, ...patch }) : o)),
    );

  const remove = (id: string) => {
    setOverlays((current) => current.filter((o) => o.id !== id));
    setEditingId(null);
  };

  /** Dragging one piece of text, without the photo moving underneath it. */
  const dragText = (id: string) => ({
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      event.stopPropagation();
      event.currentTarget.setPointerCapture(event.pointerId);
      dragging.current = id;
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      event.stopPropagation();
      if (dragging.current !== id || !frame) return;
      const box = frameRef.current?.getBoundingClientRect();
      if (!box) return;
      change(id, {
        x: (event.clientX - box.left) / box.width,
        y: (event.clientY - box.top) / box.height,
      });
    },
    onPointerUp: (event: PointerEvent<HTMLElement>) => {
      event.stopPropagation();
      dragging.current = null;
    },
    onPointerCancel: () => {
      dragging.current = null;
    },
  });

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
        <div className="flex items-center gap-1">
          <h2 className="text-sm font-semibold">Crop photo</h2>
          <button
            type="button"
            onClick={addText}
            disabled={overlays.length >= MAX_OVERLAYS}
            aria-label="Add text"
            className="flex h-9 w-9 items-center justify-center rounded-full text-white/85 transition hover:bg-white/10 disabled:opacity-40"
          >
            <Type className="h-[1.05rem] w-[1.05rem]" />
          </button>
        </div>
        <button
          ref={doneRef}
          type="button"
          disabled={!ready}
          onClick={() => {
            if (ready) onDone(cropRect(view, image, frame), overlays);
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
          {/* The words, where the student put them. Drawn here as HTML and
              again onto the canvas on the way out, at the same fraction of the
              frame, so what they place is what gets uploaded. */}
          {overlays.map((overlay) => (
            <button
              key={overlay.id}
              type="button"
              {...dragText(overlay.id)}
              onClick={(event) => {
                event.stopPropagation();
                setEditingId(overlay.id);
              }}
              className="absolute max-w-[86%] -translate-x-1/2 -translate-y-1/2 touch-none whitespace-pre-wrap wrap-break-word px-1 text-center leading-[1.18]"
              style={{
                left: `${overlay.x * 100}%`,
                top: `${overlay.y * 100}%`,
                fontSize: frame ? `${overlay.size * frame.height}px` : undefined,
                fontWeight: 700,
                ...(overlay.style === "highlight"
                  ? { color: "#21081c" }
                  : { color: "#fff", textShadow: "0 0.04em 0.28em rgba(0,0,0,0.55)" }),
              }}
            >
              <span
                className={cn(
                  overlay.style === "highlight" &&
                    "box-decoration-clone rounded-[0.34em] bg-white/92 px-[0.42em] py-[0.1em]",
                )}
              >
                {overlay.text || "Your words"}
              </span>
            </button>
          ))}

          {/* Thirds, to line things up against. */}
          <span aria-hidden className="pointer-events-none absolute inset-y-0 left-1/3 w-px bg-white/25" />
          <span aria-hidden className="pointer-events-none absolute inset-y-0 left-2/3 w-px bg-white/25" />
          <span aria-hidden className="pointer-events-none absolute inset-x-0 top-1/3 h-px bg-white/25" />
          <span aria-hidden className="pointer-events-none absolute inset-x-0 top-2/3 h-px bg-white/25" />
        </div>
      </div>

      {editing && (
        /* Typing happens here rather than on the photo: a caret on a picture
           is hard to see, and the keyboard would cover what it is writing. */
        <div className="shrink-0 border-t border-white/15 bg-black/80 px-4 pb-3 pt-3">
          <textarea
            ref={textRef}
            rows={2}
            value={editing.text}
            maxLength={MAX_OVERLAY_CHARS}
            onChange={(event) => change(editing.id, { text: event.target.value })}
            placeholder="Say something over it…"
            aria-label="Text on the photo"
            className="w-full resize-none rounded-xl bg-white/10 px-3 py-2 text-base text-white outline-hidden placeholder:text-white/40"
          />
          <div className="mt-2 flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                change(editing.id, {
                  style: editing.style === "plain" ? "highlight" : "plain",
                })
              }
              className="min-h-10 rounded-full bg-white/10 px-3.5 text-sm font-semibold tap"
            >
              {editing.style === "plain" ? "Highlight" : "Plain"}
            </button>
            <input
              type="range"
              min={0.04}
              max={0.16}
              step={0.005}
              value={editing.size}
              onChange={(event) => change(editing.id, { size: Number(event.target.value) })}
              aria-label="Text size"
              className="min-h-10 w-full accent-primary"
            />
            <button
              type="button"
              onClick={() => remove(editing.id)}
              aria-label="Remove this text"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white/80 hover:bg-white/10"
            >
              <Trash2 className="h-[1.05rem] w-[1.05rem]" />
            </button>
            <button
              type="button"
              onClick={() => setEditingId(null)}
              className="min-h-10 shrink-0 rounded-full bg-white px-4 text-sm font-semibold text-black tap"
            >
              Done
            </button>
          </div>
        </div>
      )}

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
          Drag to move, pinch or slide to zoom. Tap{" "}
          <Type className="inline h-3 w-3 align-[-1px]" aria-hidden /> to write on it.
          This is how it will look in the feed.
        </p>
      </footer>
    </>
  );
}
