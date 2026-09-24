import { motion } from "framer-motion";

/**
 * The dark fill that grows in behind a selected option. Render it first inside
 * a `relative isolate overflow-hidden` button; it takes the button's radius.
 */
export function SelectionFill({ selected }: { selected: boolean }) {
  return (
    <motion.span
      aria-hidden
      className="absolute inset-0 -z-10 rounded-[inherit] bg-foreground"
      initial={false}
      animate={selected ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.6 }}
      transition={{
        type: "spring",
        stiffness: 460,
        damping: 38,
        opacity: { duration: 0.18 },
      }}
    />
  );
}
