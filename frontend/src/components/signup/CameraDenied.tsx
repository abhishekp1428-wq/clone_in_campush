import { AnimatePresence, motion } from "framer-motion";
import { CameraOff } from "lucide-react";
import { useState } from "react";

/** Shown inside the camera frame when camera access was refused or is unavailable. */
export function CameraDenied({ onRetry }: { onRetry: () => void }) {
  const [helpOpen, setHelpOpen] = useState(false);
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-full bg-white/10 text-white">
        <CameraOff className="h-6 w-6" />
      </div>
      <p className="mt-4 text-base font-semibold text-white">
        We need your camera for this check.
      </p>
      <p className="mt-1.5 max-w-[28ch] text-xs leading-relaxed text-white/70">
        Camera access is required to complete human verification.
      </p>
      <p className="mt-1 max-w-[30ch] text-[0.68rem] leading-relaxed text-white/50">
        Check your browser's camera permissions, then try again.
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-5 rounded-full bg-white px-6 py-2.5 text-sm font-semibold text-foreground transition hover:bg-white/90 tap"
      >
        Try again
      </button>
      <button
        type="button"
        onClick={() => setHelpOpen((open) => !open)}
        aria-expanded={helpOpen}
        className="mt-3 text-xs font-medium text-white/70 underline underline-offset-2 transition hover:text-white"
      >
        How to allow camera access
      </button>
      <AnimatePresence>
        {helpOpen && (
          <motion.ol
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="mt-3 space-y-1.5 overflow-hidden text-left text-[0.7rem] leading-relaxed text-white/70"
          >
            <li>1. Open this site's settings in your browser.</li>
            <li>2. Set Camera to “Allow”.</li>
            <li>3. Come back and tap Try again.</li>
          </motion.ol>
        )}
      </AnimatePresence>
    </div>
  );
}
