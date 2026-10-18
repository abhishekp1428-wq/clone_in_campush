import type { CSSProperties, ReactNode } from "react";
import { AbsoluteFill } from "remotion";

export const FRAME_W = 1080;
export const FRAME_H = 1920;
export const PERSPECTIVE = 1800;

/** A 3D space with its vanishing point at the centre of the frame. */
export function Stage({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <AbsoluteFill
      style={{
        perspective: PERSPECTIVE,
        perspectiveOrigin: "50% 50%",
        transformStyle: "preserve-3d",
        overflow: "hidden",
        ...style,
      }}
    >
      {children}
    </AbsoluteFill>
  );
}

export interface Pose {
  x?: number;
  y?: number;
  z?: number;
  rx?: number;
  ry?: number;
  rz?: number;
  scale?: number;
}

/** Places a w × h element with its centre at (x, y, z), turned and scaled. */
export function Placed({ w, h, pose, children, style }: { w: number; h: number; pose: Pose; children: ReactNode; style?: CSSProperties }) {
  const { x = FRAME_W / 2, y = FRAME_H / 2, z = 0, rx = 0, ry = 0, rz = 0, scale = 1 } = pose;
  return (
    <div
      style={{
        position: "absolute",
        left: x - w / 2,
        top: y - h / 2,
        width: w,
        height: h,
        transformStyle: "preserve-3d",
        transform: `translate3d(0,0,${z}px) rotateX(${rx}deg) rotateY(${ry}deg) rotateZ(${rz}deg) scale(${scale})`,
        ...style,
      }}
    >
      {children}
    </div>
  );
}

/** Where a point on a turned card lands on screen (CSS perspective maths). */
export function project(
  card: { x: number; y: number; z?: number; ry: number },
  local: { x: number; y: number },
): { x: number; y: number } {
  const rad = (card.ry * Math.PI) / 180;
  const X = card.x + local.x * Math.cos(rad);
  const Z = (card.z ?? 0) - local.x * Math.sin(rad);
  const Y = card.y + local.y;
  const k = PERSPECTIVE / (PERSPECTIVE - Z);
  return { x: FRAME_W / 2 + (X - FRAME_W / 2) * k, y: FRAME_H / 2 + (Y - FRAME_H / 2) * k };
}

/** A cinematic grade laid over live-action footage: plum shadows, warm highlights. */
export function Grade({ strength = 1 }: { strength?: number }) {
  return (
    <>
      <AbsoluteFill style={{ background: "hsl(282 50% 18%)", mixBlendMode: "color", opacity: 0.28 * strength }} />
      <AbsoluteFill
        style={{
          background: "linear-gradient(180deg, hsl(270 60% 8% / 0.55), transparent 35%, transparent 65%, hsl(290 60% 6% / 0.7))",
          opacity: strength,
        }}
      />
      <AbsoluteFill style={{ background: "hsl(350 70% 55%)", mixBlendMode: "soft-light", opacity: 0.12 * strength }} />
    </>
  );
}
