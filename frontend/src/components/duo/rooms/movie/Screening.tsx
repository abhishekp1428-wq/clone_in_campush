import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import type { Movie, MovieScene } from "@/types";

/** The demo screening draws at half the phone's refresh rate: it's a mood, not a game. */
const FPS = 30;

type Draw = (ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => void;

const sky = (ctx: CanvasRenderingContext2D, w: number, h: number, from: string, to: string) => {
  const gradient = ctx.createLinearGradient(0, 0, 0, h);
  gradient.addColorStop(0, from);
  gradient.addColorStop(1, to);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, w, h);
};

/** Deterministic pseudo-random in [0,1) for star and window positions. */
const rand = (i: number) => {
  const x = Math.sin(i * 12.9898) * 43758.5453;
  return x - Math.floor(x);
};

const SCENES: Readonly<Record<MovieScene, Draw>> = {
  // A road at dusk: the sun sinking, hills sliding past, dashes running towards you.
  road: (ctx, w, h, t) => {
    sky(ctx, w, h, "#3a2050", "#f0885f");
    const horizon = h * 0.58;
    ctx.fillStyle = "#ffd9a0";
    ctx.beginPath();
    ctx.arc(w * 0.5, horizon - 30 + Math.sin(t * 0.1) * 4, 34, 0, Math.PI * 2);
    ctx.fill();
    for (const [depth, colour] of [[0.55, "#6a3a63"], [0.8, "#47284a"]] as const) {
      ctx.fillStyle = colour;
      ctx.beginPath();
      ctx.moveTo(0, horizon);
      for (let x = 0; x <= w; x += 20) {
        const offset = (t * 18 * depth) % (w + 200);
        ctx.lineTo(x, horizon - 26 * depth * Math.abs(Math.sin((x + offset) * 0.012)));
      }
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.fill();
    }
    ctx.fillStyle = "#2a1730";
    ctx.beginPath();
    ctx.moveTo(w * 0.2, h);
    ctx.lineTo(w * 0.46, horizon);
    ctx.lineTo(w * 0.54, horizon);
    ctx.lineTo(w * 0.8, h);
    ctx.fill();
    ctx.strokeStyle = "#ffe9c4";
    ctx.lineWidth = 3;
    for (let i = 0; i < 6; i++) {
      const p = ((t * 0.45 + i / 6) % 1) ** 2;
      const y = horizon + (h - horizon) * p;
      ctx.globalAlpha = Math.min(1, p * 3);
      ctx.beginPath();
      ctx.moveTo(w * 0.5, y);
      ctx.lineTo(w * 0.5, y + 12 + p * 26);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  },
  // Rain down a window, city lights blurred behind it.
  rain: (ctx, w, h, t) => {
    sky(ctx, w, h, "#16263a", "#2c4a5e");
    for (let i = 0; i < 14; i++) {
      ctx.fillStyle = `hsla(${38 + rand(i) * 40}, 80%, 70%, 0.22)`;
      ctx.beginPath();
      ctx.arc(rand(i) * w, h * (0.45 + rand(i + 9) * 0.5), 12 + rand(i + 3) * 18, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = "rgba(220,240,255,0.45)";
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 60; i++) {
      const x = rand(i) * w;
      const speed = 90 + rand(i + 5) * 120;
      const y = (rand(i + 2) * h + t * speed) % (h + 40);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 2, y + 14 + rand(i + 7) * 10);
      ctx.stroke();
    }
  },
  // Campus at night: lit windows, lamps, a slow drift of warm light.
  campus: (ctx, w, h, t) => {
    sky(ctx, w, h, "#0e1a26", "#1d3040");
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = `rgba(255,255,255,${0.25 + rand(i) * 0.5})`;
      ctx.fillRect(rand(i) * w, rand(i + 11) * h * 0.4, 1.4, 1.4);
    }
    const base = h * 0.78;
    for (let b = 0; b < 4; b++) {
      const bw = w * (0.16 + rand(b) * 0.1);
      const bx = w * (0.05 + b * 0.24);
      const bh = h * (0.22 + rand(b + 4) * 0.16);
      ctx.fillStyle = "#12202c";
      ctx.fillRect(bx, base - bh, bw, bh);
      for (let row = 0; row < 5; row++) {
        for (let col = 0; col < 3; col++) {
          const lit = rand(b * 20 + row * 3 + col) > 0.45;
          const flicker = lit && Math.sin(t * 2 + row + col + b) > -0.9;
          ctx.fillStyle = flicker ? "rgba(255,214,150,0.85)" : "rgba(255,255,255,0.06)";
          ctx.fillRect(bx + 6 + col * (bw / 3), base - bh + 8 + row * (bh / 5.5), bw / 5, bh / 12);
        }
      }
    }
    ctx.fillStyle = "#0a141c";
    ctx.fillRect(0, base, w, h - base);
    for (let l = 0; l < 3; l++) {
      const x = w * (0.2 + l * 0.3);
      ctx.fillStyle = "rgba(255,206,140,0.9)";
      ctx.beginPath();
      ctx.arc(x, base - 26, 4, 0, Math.PI * 2);
      ctx.fill();
      const glow = ctx.createRadialGradient(x, base - 26, 2, x, base - 26, 46);
      glow.addColorStop(0, "rgba(255,206,140,0.35)");
      glow.addColorStop(1, "rgba(255,206,140,0)");
      ctx.fillStyle = glow;
      ctx.fillRect(x - 46, base - 72, 92, 92);
    }
  },
  // A sky that counts: drifting stars and twelve slow pulses.
  stars: (ctx, w, h, t) => {
    sky(ctx, w, h, "#05070f", "#131a3a");
    for (let i = 0; i < 90; i++) {
      const x = (rand(i) * w + t * (2 + rand(i + 1) * 3)) % w;
      const y = rand(i + 50) * h;
      const twinkle = 0.35 + 0.65 * Math.abs(Math.sin(t * 1.4 + i));
      ctx.fillStyle = `rgba(226,232,255,${twinkle})`;
      ctx.fillRect(x, y, 1.6, 1.6);
    }
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2;
      const pulse = Math.max(0, Math.sin(t * 1.6 - i * 0.4));
      ctx.fillStyle = `rgba(200,190,255,${0.15 + pulse * 0.7})`;
      ctx.beginPath();
      ctx.arc(w / 2 + Math.cos(angle) * w * 0.28, h / 2 + Math.sin(angle) * h * 0.3, 2 + pulse * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  },
  // Sea and moonlight, waves rolling.
  sea: (ctx, w, h, t) => {
    sky(ctx, w, h, "#122b3f", "#ecb98a");
    const horizon = h * 0.52;
    ctx.fillStyle = "rgba(255,246,228,0.9)";
    ctx.beginPath();
    ctx.arc(w * 0.72, horizon - 46, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#14384f";
    ctx.fillRect(0, horizon, w, h - horizon);
    ctx.strokeStyle = "rgba(255,246,228,0.35)";
    ctx.lineWidth = 2;
    for (let i = 0; i < 9; i++) {
      const y = horizon + 10 + i * ((h - horizon) / 9);
      ctx.beginPath();
      for (let x = 0; x <= w; x += 12) {
        ctx.lineTo(x, y + Math.sin((x + t * (30 + i * 12)) * 0.03) * (1.5 + i * 0.5));
      }
      ctx.stroke();
    }
  },
  // A stage at night: skyline, sweeping lights, a crowd of small glows.
  city: (ctx, w, h, t) => {
    sky(ctx, w, h, "#180d2e", "#5a1d46");
    const base = h * 0.7;
    for (let b = 0; b < 7; b++) {
      const bw = w * 0.14;
      const bh = h * (0.16 + rand(b) * 0.3);
      ctx.fillStyle = "#130a22";
      ctx.fillRect(b * bw, base - bh, bw - 4, bh);
    }
    for (let s = 0; s < 3; s++) {
      const sweep = Math.sin(t * 0.6 + s * 2) * w * 0.35;
      const x = w * 0.5 + sweep;
      const beam = ctx.createLinearGradient(x, h, w * 0.5, 0);
      beam.addColorStop(0, "rgba(255,210,120,0.28)");
      beam.addColorStop(1, "rgba(255,120,190,0)");
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(w * 0.5, h);
      ctx.lineTo(x - 40, 0);
      ctx.lineTo(x + 40, 0);
      ctx.fill();
    }
    ctx.fillStyle = "#0d0718";
    ctx.fillRect(0, base, w, h - base);
    for (let i = 0; i < 50; i++) {
      const x = rand(i) * w;
      const y = base + 10 + rand(i + 3) * (h - base - 14);
      ctx.fillStyle = `rgba(255,210,150,${0.3 + 0.5 * Math.abs(Math.sin(t * 2 + i))})`;
      ctx.beginPath();
      ctx.arc(x, y, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
  },
};

/**
 * A "screening": the movie's scene, animated from the player's position. There
 * is no video file — the picture is drawn here, locally, so the Movie Room can
 * show a shared watch with nothing licensed.
 */
export function Screening({
  movie,
  playing,
  positionOf,
  className,
}: {
  movie: Movie;
  playing: boolean;
  /** Reads the screening position (ms) at draw time. */
  positionOf: () => number;
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const draw = SCENES[movie.scene];
    let frame = 0;
    let last = 0;
    // Paused, it still ticks slowly so scrubbing shows where you are.
    const interval = playing ? 1000 / FPS : 250;
    const render = (now: number) => {
      frame = requestAnimationFrame(render);
      if (now - last < interval) return;
      last = now;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw(ctx, width, height, positionOf() / 1000);
    };
    frame = requestAnimationFrame(render);
    return () => {
      if (frame) cancelAnimationFrame(frame);
    };
  }, [movie.scene, playing, positionOf]);

  return (
    <canvas
      ref={canvasRef}
      className={cn("block h-full w-full", className)}
      role="img"
      aria-label={`${movie.title}: a demo screening`}
    />
  );
}
