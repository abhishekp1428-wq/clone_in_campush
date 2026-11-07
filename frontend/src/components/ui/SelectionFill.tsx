import { motion } from "framer-motion";
import { useEffect, useRef } from "react";

/**
 * The rani fill that grows in behind a selected option. Render it first inside
 * a `relative isolate overflow-hidden` button; it takes the button's radius.
 */
export function SelectionFill({ selected }: { selected: boolean }) {
  const fill = useRef<HTMLSpanElement>(null);

  // It grows from where the finger landed, like ink meeting paper.
  useEffect(() => {
    const button = fill.current?.parentElement;
    if (!button) return;
    const landed = (event: PointerEvent) => {
      const box = button.getBoundingClientRect();
      if (fill.current) {
        fill.current.style.transformOrigin = `${event.clientX - box.left}px ${event.clientY - box.top}px`;
      }
    };
    button.addEventListener("pointerdown", landed);
    return () => button.removeEventListener("pointerdown", landed);
  }, []);

  return (
    <motion.span
      ref={fill}
      aria-hidden
      className="absolute inset-0 -z-10 rounded-[inherit] bg-primary"
      initial={false}
      animate={selected ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.2 }}
      transition={{
        type: "spring",
        stiffness: 460,
        damping: 38,
        opacity: { duration: 0.18 },
      }}
    />
  );
}
