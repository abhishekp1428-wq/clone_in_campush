import { motion, useReducedMotion, type MotionProps } from "framer-motion";
import { ArrowRight } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { Logo } from "@/components/brand/Logo";
import { EASE_OUT_QUINT } from "@/lib/motion";

type Entrance = Pick<MotionProps, "initial" | "animate" | "transition">;

/** One line of type rising out of a slit in the sheet. */
function Line({ children, delay }: { children: string; delay: number }) {
  const reduce = useReducedMotion();
  return (
    <span className="-mx-1 -mb-2 block overflow-hidden px-1 pb-2">
      <motion.span
        className="block"
        initial={reduce ? { opacity: 0 } : { y: "108%", rotate: 3 }}
        animate={reduce ? { opacity: 1 } : { y: 0, rotate: 0 }}
        transition={{ duration: 0.62, delay: reduce ? 0 : delay, ease: EASE_OUT_QUINT }}
      >
        {children}
      </motion.span>
    </span>
  );
}

/**
 * The first screen of the installed app: one sheet of rani pink, a line big
 * enough to read at arm's length, and the two ways in.
 */
export default function Welcome() {
  const navigate = useNavigate();
  const reduce = useReducedMotion();

  const enter = (delay: number): Entrance =>
    reduce
      ? { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { duration: 0.2 } }
      : {
          initial: { opacity: 0, y: 16 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.5, delay, ease: EASE_OUT_QUINT },
        };

  return (
    <div className="relative grid min-h-app grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden bg-primary px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1.75rem,env(safe-area-inset-top))] text-ink">
      <Logo tone="ink" />

      <div className="flex flex-col justify-center py-8">
        <h1 className="font-display text-[3.35rem] leading-[1.02]">
          <Line delay={0.08}>Find your</Line> <Line delay={0.16}>people.</Line>
        </h1>
        <p className="font-display mt-1 text-[3.35rem] leading-[1.02] text-paper">
          <Line delay={0.3}>Or your</Line> <Line delay={0.38}>person.</Line>
        </p>
        <motion.p {...enter(0.34)} className="mt-5 max-w-[19rem] text-[1.2rem] font-medium leading-snug">
          The social and dating app for your college, and nobody else's.
        </motion.p>
      </div>

      <motion.div {...enter(0.46)}>
        <button
          type="button"
          onClick={() => navigate(ROUTES.signup)}
          className="group flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-ink text-[1.1rem] font-semibold text-paper outline-none transition-transform active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:ring-offset-primary"
        >
          Join Campus Crush
          <ArrowRight className="h-5 w-5 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden />
        </button>
        <button
          type="button"
          onClick={() => navigate(ROUTES.login)}
          className="mt-2 min-h-12 w-full rounded-full text-[1.05rem] font-medium outline-none focus-visible:ring-2 focus-visible:ring-ink"
        >
          Already have an account? <span className="font-bold underline underline-offset-4">Log in</span>
        </button>
        <p className="mt-2 text-center text-[0.85rem] leading-snug">
          College email required. 18+. By continuing, you agree to our{" "}
          <Link to={ROUTES.guidelines} className="underline underline-offset-2">
            Community guidelines
          </Link>{" "}
          and{" "}
          <Link to={ROUTES.privacy} className="underline underline-offset-2">
            Privacy notice
          </Link>
          .
        </p>
      </motion.div>
    </div>
  );
}
