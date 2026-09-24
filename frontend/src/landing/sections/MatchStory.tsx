import { motion, type Variants } from "framer-motion";
import { Heart, RotateCcw } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { CtaLink } from "../components/CtaLink";
import { Face } from "../components/Face";
import { SectionHeader } from "../components/SectionHeader";
import { PARTNER, SHARED_COUNT, SHARED_SHORT, VIEWER } from "../data";
import { CONTAINER, EASE, SECTION_Y, SPRINGS } from "../tokens";

// Each card starts out beside the centre line; matched, they lean in and overlap.
const card = (side: -1 | 1): Variants => ({
  apart: { x: side * 90, rotate: side * 14, opacity: 0 },
  matched: {
    x: -side * 22,
    rotate: side * 6,
    opacity: 1,
    transition: { ...SPRINGS.soft, delay: 0.15 },
  },
});

const heart: Variants = {
  apart: { scale: 0, opacity: 0 },
  matched: { scale: 1, opacity: 1, transition: { ...SPRINGS.snappy, delay: 0.85 } },
};

const after = (delay: number): Variants => ({
  apart: { opacity: 0, y: 12 },
  matched: { opacity: 1, y: 0, transition: { duration: 0.7, ease: EASE, delay } },
});

function Card({ photo, name, side }: { photo: string | undefined; name: string; side: -1 | 1 }) {
  return (
    <motion.div
      variants={card(side)}
      className={cn(
        "absolute top-0 h-[15.5rem] w-[11.5rem] overflow-hidden rounded-[1.6rem] card-shadow ring-4 ring-background sm:h-[18rem] sm:w-[13rem]",
        side < 0 ? "right-1/2" : "left-1/2",
      )}
      style={{ originY: 1 }}
    >
      <Face src={photo} px={260} className="absolute inset-0 h-full w-full" />
      <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-4 pb-3 pt-10 font-display text-xl text-white">
        {name}
      </span>
    </motion.div>
  );
}

export function MatchStory() {
  // Changing the key remounts the stage, which plays it again.
  const [take, setTake] = useState(0);

  return (
    <section id="match" aria-labelledby="match-title" className={cn(SECTION_Y, "relative overflow-hidden bg-card/70")}>
      <div className={cn(CONTAINER, "grid items-center gap-10 sm:gap-14 lg:grid-cols-[0.95fr_1.05fr] lg:gap-20")}>
        <SectionHeader
          eyebrow="Match"
          title="When interest goes *both ways.*"
          titleId="match-title"
          lead="A like is quiet — nobody knows until they like you back. Then it's a match, and the first thing you see is what you already have in common."
        />

        <motion.div
          key={take}
          initial="apart"
          whileInView="matched"
          viewport={{ once: true, amount: 0.45 }}
          className="relative flex flex-col items-center"
        >
          <div className="relative h-[16.5rem] w-full max-w-[26rem] sm:h-[19rem]">
            <Card photo={VIEWER.photo} name={VIEWER.name} side={-1} />
            <Card photo={PARTNER.photos[0]} name={PARTNER.name} side={1} />
            <motion.span
              variants={heart}
              className="absolute left-1/2 top-[42%] flex h-16 w-16 -ml-8 items-center justify-center rounded-full gradient-rose text-white shadow-[0_16px_34px_-12px_hsl(350_78%_50%/0.8)]"
            >
              <Heart className="h-7 w-7 fill-current" aria-hidden />
            </motion.span>
          </div>

          <motion.p variants={after(1.15)} className="mt-8 font-display text-[clamp(2.4rem,6vw,3.4rem)] leading-none">
            You matched.
          </motion.p>
          <motion.p variants={after(1.3)} className="mt-3 text-muted-foreground">
            {SHARED_COUNT} things you already have in common
          </motion.p>
          <motion.ul variants={after(1.45)} className="mt-4 flex flex-wrap justify-center gap-2">
            {SHARED_SHORT.slice(0, 3).map((line) => (
              <li key={line} className="rounded-full bg-accent px-3 py-1.5 text-[0.8rem] font-medium text-plum">
                {line}
              </li>
            ))}
          </motion.ul>
          <motion.div variants={after(1.65)} className="mt-8 flex items-center gap-3">
            <CtaLink to="#duo" tone="rose">
              Start your Duo
            </CtaLink>
            <button
              type="button"
              onClick={() => setTake((n) => n + 1)}
              className="flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground ring-1 ring-border outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary"
              aria-label="Play the match again"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          </motion.div>
        </motion.div>
      </div>
    </section>
  );
}
