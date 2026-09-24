import { motion } from "framer-motion";
import {
  ArrowRight,
  Camera,
  Clock,
  EyeOff,
  type LucideIcon,
} from "lucide-react";

const POINTS: readonly { icon: LucideIcon; text: string }[] = [
  { icon: Clock, text: "Only takes a few seconds" },
  { icon: Camera, text: "Uses your camera for this check" },
  { icon: EyeOff, text: "Not part of your public profile" },
];

export function HumanIntroStep({ onContinue }: { onContinue: () => void }) {
  return (
    <div className="flex flex-1 flex-col">
      <h1 className="font-display text-3xl leading-tight">One quick check.</h1>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
        Let's make sure there's a real person behind this account.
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
          className="flex w-full items-center justify-center gap-2 rounded-full bg-foreground py-4 text-sm font-semibold text-background transition-[filter] hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          Continue <ArrowRight className="h-4 w-4" aria-hidden />
        </motion.button>
      </div>
    </div>
  );
}
