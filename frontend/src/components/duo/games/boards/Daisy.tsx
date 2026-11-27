import { motion } from "framer-motion";
import { daisyName } from "@/lib/games/petals";
import { INK, SPRING } from "@/lib/motion";
import { GOLD, INK as PEN, PAPER, YOU } from "../marks/papers";

const FALL_ORDER = [3, 6, 1, 5, 2, 4, 0] as const;

const CENTER = { x: 95, y: 64 };
const SLOT_RADIUS = 26;
const SLOT_ANGLE = 51.4;
const PETAL_SIZE = { rx: 13, ry: 25 };
const GROUND = [
  { x: 34, y: 168, rotate: 72 },
  { x: 156, y: 172, rotate: -56 },
  { x: 60, y: 174, rotate: 82 },
  { x: 130, y: 174, rotate: -80 },
  { x: 12, y: 170, rotate: 64 },
  { x: 178, y: 170, rotate: -50 },
  { x: 96, y: 176, rotate: 88 },
] as const;

interface DaisyProps {
  wrong: number;
  setter: boolean;
  reduce: boolean;
  falling: number | null;
}

export function Daisy({ wrong, setter, reduce, falling }: DaisyProps) {
  const fallPen = setter ? PEN : YOU;
  return (
    <svg
      role="img"
      aria-label={daisyName(wrong)}
      viewBox="0 0 190 190"
      className="mx-auto mt-1 aspect-square w-[min(190px,48vw)] shrink-0 overflow-visible"
    >
      <path d="M95 77C95 101 92 126 95 154" fill="none" stroke="hsl(var(--foreground))" strokeWidth="3" />
      <path d="M95 119C75 109 70 99 73 91C84 91 92 101 95 119Z" fill="none" stroke="hsl(var(--foreground))" strokeWidth="2.6" />
      {Array.from({ length: FALL_ORDER.length }, (_, slot) => {
        const fallNumber = FALL_ORDER.indexOf(slot as (typeof FALL_ORDER)[number]) + 1;
        const fallen = wrong >= fallNumber;
        const angle = SLOT_ANGLE * slot;
        const radians = (angle * Math.PI) / 180;
        const x = CENTER.x + Math.sin(radians) * SLOT_RADIUS;
        const y = CENTER.y - Math.cos(radians) * SLOT_RADIUS;
        const ground = GROUND[fallNumber - 1] ?? GROUND[0];
        const target = fallen ? ground : { x, y, rotate: angle };
        const transition = reduce ? { duration: 0 } : SPRING.soft;
        return (
          <motion.g
            key={slot}
            initial={false}
            animate={{ x: target.x, y: target.y, rotate: target.rotate }}
            transition={transition}
            data-petal-slot={slot}
            data-on-flower={!fallen || undefined}
            data-fallen={fallen || undefined}
            data-falling={falling === fallNumber || undefined}
          >
            <motion.ellipse
              cx="0"
              cy="0"
              rx={PETAL_SIZE.rx}
              ry={PETAL_SIZE.ry}
              fill={PAPER}
              stroke={PEN}
              strokeWidth="2.6"
              initial={false}
              animate={{ opacity: fallen ? 0 : 1 }}
              transition={reduce ? { duration: 0 } : INK}
            />
            <motion.ellipse
              cx="0"
              cy="0"
              rx={PETAL_SIZE.rx}
              ry={PETAL_SIZE.ry}
              fill={PAPER}
              stroke={fallPen}
              strokeWidth="2.6"
              initial={false}
              animate={{ opacity: fallen ? 1 : 0 }}
              transition={reduce ? { duration: 0 } : INK}
            />
          </motion.g>
        );
      })}
      <circle cx={CENTER.x} cy={CENTER.y} r="15" fill={GOLD} stroke={PEN} strokeWidth="2.6" />
    </svg>
  );
}
