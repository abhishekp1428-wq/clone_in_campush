import { AbsoluteFill } from "remotion";
import { mulberry32 } from "../lib/random";

/** Darkened corners: keeps the eye in the centre of a vertical frame. */
export function Vignette({ strength = 0.7 }: { strength?: number }) {
  return (
    <AbsoluteFill
      style={{
        pointerEvents: "none",
        background: `radial-gradient(120% 80% at 50% 50%, transparent 45%, rgba(4,2,8,${strength}) 100%)`,
      }}
    />
  );
}

/** Slow volumetric haze: two soft plum/violet clouds drifting across the dark. */
export function Haze({ t, intensity = 1 }: { t: number; intensity?: number }) {
  const a = Math.sin(t * 0.21) * 90;
  const b = Math.cos(t * 0.17) * 110;
  return (
    <AbsoluteFill style={{ pointerEvents: "none", opacity: intensity, mixBlendMode: "screen" }}>
      <div
        style={{
          position: "absolute",
          left: -300 + a,
          top: 160 + b * 0.4,
          width: 1200,
          height: 900,
          background: "radial-gradient(closest-side, hsl(282 45% 22% / 0.55), transparent)",
          filter: "blur(40px)",
        }}
      />
      <div
        style={{
          position: "absolute",
          right: -360 + b * 0.6,
          bottom: 120 + a * 0.5,
          width: 1300,
          height: 1000,
          background: "radial-gradient(closest-side, hsl(334 45% 24% / 0.38), transparent)",
          filter: "blur(50px)",
        }}
      />
    </AbsoluteFill>
  );
}

/** A soft beam of light falling from above, like a studio key light through haze. */
export function Beam({ opacity = 0.35, x = 540, angle = -18, color = "hsl(300 40% 70%)" }: {
  opacity?: number;
  x?: number;
  angle?: number;
  color?: string;
}) {
  return (
    <AbsoluteFill style={{ pointerEvents: "none", mixBlendMode: "screen", opacity }}>
      <div
        style={{
          position: "absolute",
          left: x - 260,
          top: -300,
          width: 520,
          height: 2300,
          transform: `rotate(${angle}deg)`,
          transformOrigin: "50% 0%",
          background: `linear-gradient(180deg, ${color} 0%, transparent 75%)`,
          filter: "blur(70px)",
          maskImage: "linear-gradient(90deg, transparent, black 30%, black 70%, transparent)",
        }}
      />
    </AbsoluteFill>
  );
}

const BOKEH = (() => {
  const rand = mulberry32(2026);
  return Array.from({ length: 26 }, () => ({
    x: rand() * 1080,
    y: rand() * 1920,
    size: 18 + rand() ** 2 * 110,
    speed: 6 + rand() * 18,
    phase: rand() * Math.PI * 2,
    hue: rand() < 0.35 ? 350 : rand() < 0.6 ? 38 : 290,
    alpha: 0.05 + rand() * 0.14,
  }));
})();

/** Out-of-focus specks of light drifting upward: depth without distraction. */
export function Bokeh({ t, opacity = 1, seedShift = 0 }: { t: number; opacity?: number; seedShift?: number }) {
  return (
    <AbsoluteFill style={{ pointerEvents: "none", opacity, mixBlendMode: "screen" }}>
      {BOKEH.map((p, i) => {
        const y = ((p.y - t * p.speed * 3 + seedShift * 131 + 2400) % 2200) - 140;
        const x = p.x + Math.sin(t * 0.4 + p.phase) * 22;
        const flicker = 0.75 + 0.25 * Math.sin(t * 1.3 + p.phase * 3);
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: x - p.size / 2,
              top: y - p.size / 2,
              width: p.size,
              height: p.size,
              borderRadius: "50%",
              background: `radial-gradient(circle, hsl(${p.hue} 80% 75% / ${p.alpha * flicker}) 0%, hsl(${p.hue} 80% 70% / ${p.alpha * 0.4 * flicker}) 45%, transparent 70%)`,
            }}
          />
        );
      })}
    </AbsoluteFill>
  );
}

/** A diagonal band of light passing across the frame (logo sweep, match cuts). */
export function LightSweep({ progress, width = 380, angle = 18, color = "rgba(255,240,245,0.85)" }: {
  progress: number;
  width?: number;
  angle?: number;
  color?: string;
}) {
  if (progress <= 0 || progress >= 1) return null;
  const x = -600 + progress * 2280;
  return (
    <AbsoluteFill style={{ pointerEvents: "none", mixBlendMode: "screen", overflow: "hidden" }}>
      <div
        style={{
          position: "absolute",
          left: x - width / 2,
          top: -400,
          width,
          height: 2800,
          transform: `rotate(${angle}deg)`,
          background: `linear-gradient(90deg, transparent, ${color}, transparent)`,
          filter: "blur(30px)",
        }}
      />
    </AbsoluteFill>
  );
}
