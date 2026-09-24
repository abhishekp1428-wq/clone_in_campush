import { motion } from "framer-motion";
import { Fragment, type ElementType } from "react";
import { cn } from "@/lib/utils";
import { EASE, IN_VIEW } from "../tokens";

interface Word {
  text: string;
  accent: boolean;
}

/** "Meet someone *worth knowing.*" → words, with the starred ones marked as accent. */
function parse(text: string): Word[] {
  const words: Word[] = [];
  let accent = false;
  for (const raw of text.split(" ")) {
    let word = raw;
    const opens = word.startsWith("*");
    if (opens) word = word.slice(1);
    const closes = word.endsWith("*");
    if (closes) word = word.slice(0, -1);
    words.push({ text: word, accent: accent || opens });
    if (opens) accent = true;
    if (closes) accent = false;
  }
  return words;
}

interface HeadlineProps {
  /** The line; wrap words in *asterisks* for the italic coral accent. */
  text: string;
  as?: ElementType;
  id?: string;
  className?: string;
  /** Classes for the accented words. */
  accentClassName?: string;
  delay?: number;
  /** Play on mount (the hero) rather than when scrolled into view. */
  immediate?: boolean;
}

/**
 * The page's editorial headline: words rise into place from behind a mask,
 * one after another, when the line scrolls into view. Screen readers get the
 * plain sentence once. With reduced motion (MotionConfig "user") they fade.
 */
export function Headline({
  text,
  as: Tag = "h2",
  id,
  className,
  accentClassName = "italic text-primary",
  delay = 0,
  immediate = false,
}: HeadlineProps) {
  const words = parse(text);
  const plain = words.map((word) => word.text).join(" ");
  const trigger = immediate
    ? { animate: "shown" as const }
    : { whileInView: "shown" as const, viewport: IN_VIEW };
  return (
    <Tag id={id} className={className}>
      <span className="sr-only">{plain}</span>
      <motion.span aria-hidden className="block" initial="hidden" {...trigger}>
        {words.map((word, i) => (
          <Fragment key={i}>
            {/* The mask; padding keeps descenders and italic overhangs visible. */}
            <span className="-mb-[0.14em] -mr-[0.1em] inline-block overflow-hidden pb-[0.14em] pr-[0.1em] align-bottom">
              <motion.span
                className={cn("inline-block will-change-transform", word.accent && accentClassName)}
                variants={{
                  hidden: { y: "108%", opacity: 0 },
                  shown: {
                    y: "0%",
                    opacity: 1,
                    transition: {
                      delay: delay + i * 0.06,
                      duration: 0.85,
                      ease: EASE,
                      opacity: { delay: delay + i * 0.06, duration: 0.4 },
                    },
                  },
                }}
              >
                {word.text}
              </motion.span>
            </span>
            {i < words.length - 1 && " "}
          </Fragment>
        ))}
      </motion.span>
    </Tag>
  );
}
