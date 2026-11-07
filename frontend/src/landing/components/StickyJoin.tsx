import { AnimatePresence, motion, useMotionValueEvent, useScroll } from "framer-motion";
import { useState } from "react";
import { SPRINGS } from "../tokens";
import { GetAppButton } from "./GetApp";

/**
 * On a phone the way in stays under your thumb once the hero's button has
 * scrolled away, and leaves again when the page's own last button arrives.
 */
export function StickyJoin() {
  const { scrollY } = useScroll();
  const [show, setShow] = useState(false);

  useMotionValueEvent(scrollY, "change", (y) => {
    const last = document.getElementById("join");
    const atEnd = last ? last.getBoundingClientRect().top < window.innerHeight * 0.8 : false;
    const next = y > 640 && !atEnd;
    if (next !== show) setShow(next);
  });

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          initial={{ y: "100%" }}
          animate={{ y: 0 }}
          exit={{ y: "100%" }}
          transition={SPRINGS.sheet}
          className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background px-4 pb-[max(0.6rem,env(safe-area-inset-bottom))] pt-2.5 sm:hidden"
        >
          <GetAppButton className="min-h-12 w-full text-[1.05rem]" />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
