import { motion } from "framer-motion";
import { ArrowRight, Clock, EyeOff, Sparkles, type LucideIcon } from "lucide-react";

const POINTS: readonly { icon: LucideIcon; text: string }[] = [
  { icon: Clock, text: "About ten seconds" },
  // Said plainly, and before it happens. The colours are not decoration: the
  // check works by reading how they fall on a real face, which is what stops
  // someone holding up a photo. Unannounced, it reads as a game — and for
  // anyone sensitive to flashing light, as an ambush.
  { icon: Sparkles, text: "The screen flashes colours — that's the check working" },
  { icon: EyeOff, text: "Nobody sees this. It never goes on your profile." },
];

export function HumanIntroStep({ onContinue }: { onContinue: () => void }) {
  return (
    <div className="flex flex-1 flex-col">
      <h1 className="font-display text-3xl leading-tight">One quick check.</h1>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
        So everyone here is a real student, and nobody is talking to a stranger
        behind someone else's photos.
      </p>

      <ul className="mt-7 space-y-3">
        {POINTS.map(({ icon: Icon, text }, i) => (
          <motion.li
            key={text}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 + i * 0.08, duration: 0.35 }}
            className="flex items-center gap-3 rounded-2xl bg-card px-4 py-3.5 ring-1 ring-border"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted text-foreground/70">
              <Icon className="h-4 w-4" />
            </span>
            <span className="text-sm font-medium text-foreground/90">{text}</span>
          </motion.li>
        ))}
      </ul>

      <p className="mt-6 text-xs leading-relaxed text-muted-foreground">
        Your camera is used only for this verification step.
      </p>

      <div className="mt-auto pt-6">
        <motion.button
          type="button"
          whileTap={{ scale: 0.98 }}
          onClick={onContinue}
          className="flex w-full items-center justify-center gap-2 rounded-full bg-primary py-4 text-sm font-semibold text-ink transition-[filter] hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          Continue <ArrowRight className="h-4 w-4" aria-hidden />
        </motion.button>
      </div>
    </div>
  );
}
