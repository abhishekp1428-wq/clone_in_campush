import { motion, useTransform, type MotionValue } from "framer-motion";

const HEART =
  "M300 396 C232 340 92 262 92 150 C92 76 150 34 206 40 C248 44 282 70 300 106 C318 70 352 44 394 40 C450 34 508 76 508 150 C508 262 368 340 300 396 Z";

/** Two people in profile, one cut-paper colour. Drawn facing right; the second is mirrored. */
const HER =
  "M196 92 C210 104 216 122 214 138 C213 143 212 147 214 151 C219 162 228 174 235 184 C238 189 235 195 227 196 C222 196 219 198 219 202 C222 206 225 208 224 212 C220 213 217 214 216 215 C220 218 221 222 218 226 C214 229 213 232 214 237 C216 247 209 257 196 259 C192 260 196 262 198 270 C200 292 214 312 240 330 C262 338 272 370 274 420 L18 420 C30 372 50 340 74 300 C92 268 78 220 76 170 C74 96 146 46 196 92 Z";
const HIM =
  "M198 90 C213 100 220 120 218 136 C217 142 215 146 218 151 C224 162 232 172 239 183 C242 189 238 195 229 195 C224 195 221 197 222 201 C226 205 227 208 226 212 C223 213 220 214 219 215 C223 218 224 223 220 227 C216 230 216 234 217 240 C219 252 212 263 197 266 C198 280 208 302 244 332 C268 342 280 372 282 420 L46 420 C52 376 80 344 122 322 C146 296 150 262 148 238 C124 222 100 190 96 150 C90 96 118 58 170 58 C184 60 192 74 198 90 Z";

interface MutualHeartProps {
  /** 0 when the section arrives, 1 once they've met. */
  progress: MotionValue<number>;
  className?: string;
}

/**
 * The page's one authored moment, scrubbed by the scroll: a blade traces a heart
 * out of the sheet, the heart lifts free, and two people cut from the same paper
 * come together inside it.
 */
export function MutualHeart({ progress, className }: MutualHeartProps) {
  const leftX = useTransform(progress, [0.25, 1], [-150, 0]);
  const rightX = useTransform(progress, [0.25, 1], [150, 0]);
  const cut = useTransform(progress, [0, 0.6], [0, 1]);
  const lifted = useTransform(progress, [0.56, 0.74], [0, 1]);
  const heartScale = useTransform(progress, [0.56, 0.74, 0.86], [0.9, 1.05, 1]);
  const heartRotate = useTransform(progress, [0.56, 0.86], [-5, 0]);

  return (
    <svg
      viewBox="0 0 600 420"
      overflow="visible"
      className={className}
      role="img"
      aria-label="Two people in profile, cut from paper, facing each other inside a heart"
    >
      <motion.path
        d={HEART}
        fill="none"
        stroke="hsl(var(--ink))"
        strokeWidth={3}
        strokeLinecap="round"
        style={{ pathLength: cut }}
      />
      <motion.path
        d={HEART}
        fill="hsl(var(--gold))"
        style={{ opacity: lifted, scale: heartScale, rotate: heartRotate, transformOrigin: "300px 220px" }}
      />
      <motion.g style={{ x: leftX }}>
        <g transform="translate(36 34) scale(0.92)">
          <path d={HER} fill="hsl(var(--ink))" />
        </g>
      </motion.g>
      <motion.g style={{ x: rightX }}>
        <g transform="matrix(-0.92 0 0 0.92 564 34)">
          <path d={HIM} fill="hsl(var(--ink))" />
        </g>
      </motion.g>
    </svg>
  );
}
