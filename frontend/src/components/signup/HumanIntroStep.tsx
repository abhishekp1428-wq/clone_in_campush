import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import { PaperFace } from "./liveness/PaperFace";

const NOTES: readonly { title: string; body: string }[] = [
  { title: "Find good light", body: "Face a lamp or a window, not away from one." },
  { title: "Hold your phone upright", body: "At eye level, about an arm's length away." },
  // Said plainly, and before it happens. AWS's own start screen carried this
  // warning; the check now skips that screen (RekognitionCheck), so this is
  // the warning. The colours are how the check tells a live face from a photo.
  {
    title: "Fit the oval",
    body: "Then the screen flashes colours for a few seconds. Take care if flashing light affects you.",
  },
];

export function HumanIntroStep({ onContinue }: { onContinue: () => void }) {
  const reduce = useReducedMotion();
  return (
    <div className="flex flex-1 flex-col">
      <h1 className="font-display text-3xl leading-tight">Show us you're real</h1>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
        It's what puts the verified mark on your profile, so everyone here knows
        they're talking to a real person.
      </p>

      <PaperFace className="mx-auto mt-6 h-36 w-auto" />

      <ol className="mt-6 space-y-3">
        {NOTES.map(({ title, body }, i) => (
          <motion.li
            key={title}
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.12 + i * 0.07, duration: 0.3 }}
            className="flex gap-3 rounded-[0.5rem] bg-paper px-4 py-3 text-ink odd:rotate-[-0.7deg] even:rotate-[0.5deg]"
          >
            <span className="font-shout text-lg leading-6 text-primary-ink">{i + 1}</span>
            <span>
              <span className="block font-title text-base leading-6">{title}</span>
              <span className="block text-sm text-muted-foreground">{body}</span>
            </span>
          </motion.li>
        ))}
      </ol>

      <p className="mt-6 text-xs leading-relaxed text-muted-foreground">
        Amazon Rekognition checks a short video for a live person. Only the result
        comes back to us: no images are kept, and nothing goes on your profile.
      </p>

      {/* Stays in reach however long the page is: the board shows through
          nothing, and the navigation bar never covers it. */}
      <div className="sticky bottom-0 -mx-6 mt-auto bg-background px-6 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4">
        <motion.button
          type="button"
          whileTap={{ scale: 0.98 }}
          onClick={onContinue}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-primary py-4 text-sm font-semibold text-ink transition-[filter] hover:brightness-105 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          Start the check <ArrowRight className="h-4 w-4" aria-hidden />
        </motion.button>
      </div>
    </div>
  );
}
