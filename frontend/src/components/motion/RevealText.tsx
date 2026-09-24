import { motion } from "framer-motion";
import { Fragment } from "react";
import { EASE_OUT_QUINT } from "@/lib/motion";
import { cn } from "@/lib/utils";

interface RevealTextProps {
  text: string;
  className?: string;
  /** Classes for each word, e.g. a gradient fill. */
  wordClassName?: string;
  /** Seconds before the first word starts rising. */
  delay?: number;
  /** Seconds between words. */
  stagger?: number;
  /** Seconds each word takes to rise. */
  duration?: number;
  /** Hide it from screen readers, when the parent already says the sentence. */
  decorative?: boolean;
}

/**
 * Text that rises into place word by word from behind a mask: the editorial
 * reveal used for the big moments. Screen readers get the sentence once.
 * With reduced motion (MotionConfig "user") the words simply fade in.
 */
export function RevealText({
  text,
  className,
  wordClassName,
  delay = 0,
  stagger = 0.07,
  duration = 0.75,
  decorative = false,
}: RevealTextProps) {
  const words = text.split(" ");
  return (
    <span className={cn("block", className)} aria-hidden={decorative || undefined}>
      {!decorative && <span className="sr-only">{text}</span>}
      <span aria-hidden>
        {words.map((word, i) => (
          <Fragment key={i}>
            {/* The mask; the padding keeps descenders and italic overhangs visible. */}
            <span className="-mb-[0.16em] -mr-[0.08em] inline-block overflow-hidden pb-[0.16em] pr-[0.08em] align-bottom">
              <motion.span
                className={cn("inline-block origin-bottom-left", wordClassName)}
                initial={{ y: "110%", rotate: 5, opacity: 0 }}
                animate={{ y: "0%", rotate: 0, opacity: 1 }}
                transition={{
                  delay: delay + i * stagger,
                  duration,
                  ease: EASE_OUT_QUINT,
                  opacity: { delay: delay + i * stagger, duration: duration * 0.5 },
                }}
              >
                {word}
              </motion.span>
            </span>
            {i < words.length - 1 && " "}
          </Fragment>
        ))}
      </span>
    </span>
  );
}
