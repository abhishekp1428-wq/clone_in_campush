import { useLayoutEffect, useRef } from "react";
import { AbsoluteFill } from "remotion";
import { mulberry32 } from "../lib/random";

const COLORS = ["255,214,226", "240,120,145", "255,236,205", "205,160,255", "250,196,120", "255,248,240"];

interface Seed {
  /** Where on the phone's face it starts, −0.5…0.5 across and down. */
  u: number;
  v: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  color: string;
  twinkle: number;
}

const SEEDS: Seed[] = (() => {
  const rand = mulberry32(424242);
  return Array.from({ length: 1100 }, () => {
    const u = rand() - 0.5;
    const v = rand() - 0.5;
    return {
      u,
      v,
      vx: u * (300 + rand() * 520) + (rand() - 0.5) * 280,
      vy: -(200 + rand() ** 1.4 * 620),
      size: 1 + rand() ** 3 * 6,
      life: 0.8 + rand() * 1.1,
      color: COLORS[Math.floor(rand() * COLORS.length)] ?? "255,255,255",
      twinkle: rand() * Math.PI * 2,
    };
  });
})();

/** Seconds the dissolve takes to travel from the top of the phone to the bottom. */
export const DISSOLVE_SWEEP = 0.4;

/**
 * The interface releasing into light: a line passes down the phone's face and
 * everything above it lifts off as soft motes that drift up and out, slowing as
 * if through warm air, then fade into the night.
 */
export function Particles({ t, start, x, y, w, h }: { t: number; start: number; x: number; y: number; w: number; h: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = "lighter";
    const k = 1.6;
    for (const p of SEEDS) {
      const release = start + (p.v + 0.5) * DISSOLVE_SWEEP;
      const dt = t - release;
      if (dt < 0) continue;
      const age = dt / p.life;
      if (age >= 1) continue;
      const travel = (1 - Math.exp(-k * dt)) / k;
      const px = x + p.u * w + p.vx * travel;
      const py = y + p.v * h + p.vy * travel;
      const fade = (1 - age) ** 1.5 * Math.min(1, dt * 10);
      const glow = p.size * (1 + age * 2.5);
      const alpha = fade * (0.6 + 0.4 * Math.sin(p.twinkle + dt * 7));
      const g = ctx.createRadialGradient(px, py, 0, px, py, glow * 2.6);
      g.addColorStop(0, `rgba(${p.color},${alpha})`);
      g.addColorStop(0.35, `rgba(${p.color},${alpha * 0.4})`);
      g.addColorStop(1, `rgba(${p.color},0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, py, glow * 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }, [t, start, x, y, w, h]);
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <canvas ref={ref} width={1080} height={1920} style={{ width: "100%", height: "100%" }} />
    </AbsoluteFill>
  );
}
