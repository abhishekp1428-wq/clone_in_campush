import { motion, useReducedMotion } from "framer-motion";

/**
 * A cut-paper face in the check's oval, with the rani arc of a scan. A drawing,
 * never a photograph: the app shows real students or nobody (DESIGN.md,
 * "Sample people").
 */
export function PaperFace({ className }: { className?: string }) {
  const reduce = useReducedMotion();
  return (
    <motion.svg
      viewBox="0 0 200 220"
      aria-hidden
      // The tilt comes from framer-motion alone: a rotate class as well would
      // add to it (Tailwind 4's `rotate` is its own CSS property).
      className={className}
      initial={reduce ? { opacity: 0, rotate: -2 } : { opacity: 0, y: 10, rotate: -6 }}
      animate={reduce ? { opacity: 1, rotate: -2 } : { opacity: 1, y: 0, rotate: -2 }}
      transition={reduce ? { duration: 0.2 } : { type: "spring", stiffness: 260, damping: 26, delay: 0.05 }}
    >
      {/* Shoulders: a sheet of marigold. */}
      <path d="M36 220 C40 178 70 160 100 160 C130 160 160 178 164 220 Z" fill="hsl(var(--gold))" />
      <rect x="86" y="128" width="28" height="40" rx="11" fill="hsl(13 62% 84%)" />
      {/* The head, with the offset shadow cut paper throws. */}
      <ellipse cx="104" cy="98" rx="40" ry="48" fill="hsl(var(--ink))" opacity="0.4" />
      <ellipse cx="100" cy="94" rx="40" ry="48" fill="hsl(var(--paper))" />
      <path
        d="M60 94 C56 58 78 42 102 42 C128 42 146 60 140 94 C132 72 118 63 100 65 C84 66 70 74 60 94 Z"
        fill="hsl(var(--plum))"
      />
      <ellipse cx="85" cy="99" rx="4" ry="5" fill="hsl(var(--ink))" />
      <ellipse cx="115" cy="99" rx="4" ry="5" fill="hsl(var(--ink))" />
      <path d="M88 119 Q100 129 112 119" stroke="hsl(var(--ink))" strokeWidth="3.5" fill="none" strokeLinecap="round" />
      {/* The oval the check asks them to fill, and the scan going round it. */}
      <ellipse
        cx="100"
        cy="100"
        rx="68"
        ry="88"
        fill="none"
        stroke="hsl(var(--paper))"
        strokeOpacity="0.55"
        strokeWidth="2.5"
        strokeDasharray="8 7"
      />
      <path d="M40 41 A76 96 0 0 1 160 41" stroke="hsl(var(--primary))" strokeWidth="5" fill="none" strokeLinecap="round" />
    </motion.svg>
  );
}
