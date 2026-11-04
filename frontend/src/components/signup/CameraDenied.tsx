import { AnimatePresence, motion } from "framer-motion";
import { CameraOff } from "lucide-react";
import { useState } from "react";
import { isNativeApp } from "@/lib/platform";

/** Shown inside the camera frame when camera access was refused or is unavailable. */
/**
 * Where the camera switch is depends on where Campus Crush is running: in a
 * browser it's the site's settings; in the Android app, Android's own settings
 * for the app (the WebView has no site settings to open).
 */
const WHERE_TO_ALLOW = {
  browser: {
    hint: "Check your browser's camera permissions, then try again.",
    steps: ["Open this site's settings in your browser.", "Set Camera to “Allow”."],
  },
  app: {
    hint: "Check Campus Crush's camera permission in your phone's settings, then try again.",
    steps: [
      "Open Settings, then Apps, then Campus Crush.",
      "Tap Permissions, then Camera, and choose “Allow only while using the app”.",
    ],
  },
} as const;

export function CameraDenied({ onRetry }: { onRetry: () => void }) {
  const [helpOpen, setHelpOpen] = useState(false);
  const [where] = useState(() => WHERE_TO_ALLOW[isNativeApp() ? "app" : "browser"]);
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
        {where.hint}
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
            {[...where.steps, "Come back and tap Try again."].map((step, index) => (
              <li key={step}>
                {index + 1}. {step}
              </li>
            ))}
          </motion.ol>
        )}
      </AnimatePresence>
    </div>
  );
}
