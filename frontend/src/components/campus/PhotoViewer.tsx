import { motion, useReducedMotion } from "framer-motion";
import { X } from "lucide-react";
import { useCallback, useEffect, useRef } from "react";
import { SafeImage } from "@/components/ui/SafeImage";
import { useScrollLock } from "@/hooks/useScrollLock";
import { pauseCampusSongs } from "./campusSongPlayback";
import { firstName } from "@/lib/campus";
import { EASE_OUT_QUINT } from "@/lib/motion";
import type { CampusPost } from "@/services";

/** A post's whole photo, uncut: the feed shows every post at the same shape. */
export function PhotoViewer({ post, onClose }: { post: CampusPost; onClose: () => void }) {
  const reduce = useReducedMotion();
  const closeRef = useRef<HTMLButtonElement>(null);
  const name = firstName(post.author.name);
  useScrollLock(true);

  const close = useCallback(() => {
    pauseCampusSongs();
    onClose();
  }, [onClose]);

  useEffect(() => {
    pauseCampusSongs();
    closeRef.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  return (
    <motion.div
      initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
      transition={{ duration: 0.2, ease: EASE_OUT_QUINT }}
      className="fixed inset-0 z-35 flex items-center justify-center bg-black"
      role="dialog"
      aria-modal="true"
      aria-label={`${post.mine ? "Your" : `${name}'s`} full photo`}
      // Only the black around the photo: the button closes for itself.
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <SafeImage
        src={post.photo.url}
        alt={post.caption ? `${name}: ${post.caption}` : `Photo from ${name}`}
        className="max-h-full max-w-full object-contain"
      />
      <button
        ref={closeRef}
        type="button"
        onClick={close}
        aria-label="Close"
        className="absolute right-2 top-[max(0.5rem,env(safe-area-inset-top))] flex h-11 w-11 items-center justify-center rounded-full bg-black/40 text-white tap"
      >
        <X className="h-6 w-6" aria-hidden />
      </button>
    </motion.div>
  );
}
