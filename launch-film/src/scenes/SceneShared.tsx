import { AbsoluteFill } from "remotion";
import { Bokeh, Haze } from "../fx/Atmosphere";
import { clamp01, EASE_IN, EASE_IN_OUT, EASE_OUT, mix, ramp, springAt, SPRING_GENTLE } from "../lib/anim";
import { C, FONT_DISPLAY, FONT_SANS } from "../theme";
import { T } from "../timing";
import { Headline, words } from "../type/Headline";
import { KAVYA, SHASHANK } from "../ui/Discover";
import { Photo, VerifiedSeal } from "../ui/kit";
import { Placed, project, Stage } from "./stage";

const CARD_W = 400;
const CARD_H = 640;
const ROWS = [
  { label: "Music", y: 138 },
  { label: "Coffee", y: 194 },
  { label: "Movies", y: 250 },
  { label: "2nd year", y: 306 },
];

interface CardSpec {
  x: number;
  y: number;
  z: number;
  ry: number;
  scale: number;
  opacity: number;
}

function FloatingCard({ person, side, lit, extra }: { person: typeof KAVYA | typeof SHASHANK; side: "left" | "right"; lit: readonly number[]; extra: string }) {
  const inner = side === "left" ? { right: 20 } : { left: 20 };
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        borderRadius: 44,
        overflow: "hidden",
        background: "hsl(280 22% 12%)",
        boxShadow: "0 60px 120px -40px rgba(0,0,0,0.9), inset 0 0 0 1.5px rgba(255,255,255,0.08)",
      }}
    >
      <Photo src={person.photo} position={person.position} />
      <div style={{ position: "absolute", inset: 0, background: "linear-gradient(to top, rgba(8,4,12,0.94) 0%, rgba(8,4,12,0.72) 45%, rgba(8,4,12,0.1) 72%, transparent)" }} />
      <div style={{ position: "absolute", left: 30, right: 30, top: CARD_H / 2 - 130, color: "white" }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
          <span style={{ fontFamily: FONT_DISPLAY, fontSize: 46, lineHeight: 1 }}>{person.name},</span>
          <span style={{ fontFamily: FONT_SANS, fontSize: 36, opacity: 0.9 }}>{person.age}</span>
          <span style={{ alignSelf: "center" }}>
            <VerifiedSeal size={28} color="hsl(350 80% 70%)" />
          </span>
        </div>
        <div style={{ fontFamily: FONT_SANS, fontSize: 21, fontWeight: 500, opacity: 0.85, marginTop: 8 }}>
          {person.program} · {person.year}
        </div>
      </div>
      <div style={{ position: "absolute", top: CARD_H / 2 + 82, ...inner, fontFamily: FONT_SANS, fontSize: 20, fontWeight: 500, color: "rgba(255,255,255,0.5)", padding: "0 6px" }}>
        {extra}
      </div>
      {ROWS.map((row, i) => {
        const l = lit[i] ?? 0;
        return (
          <div
            key={row.label}
            style={{
              position: "absolute",
              top: CARD_H / 2 + row.y - 23,
              ...inner,
              height: 46,
              padding: "0 20px",
              borderRadius: 23,
              display: "flex",
              alignItems: "center",
              fontFamily: FONT_SANS,
              fontSize: 22,
              fontWeight: 600,
              color: "white",
              background: `hsl(350 78% 63% / ${mix(0.14, 0.42, l)})`,
              boxShadow: `inset 0 0 0 1.5px hsl(350 85% 75% / ${mix(0.2, 0.9, l)}), 0 0 ${mix(0, 36, l)}px hsl(350 78% 63% / 0.6)`,
            }}
          >
            {row.label}
          </div>
        );
      })}
    </div>
  );
}

/** 9.2–12.2 s: two people, the things they already share, drawn together. */
export function SceneShared({ t }: { t: number }) {
  const inA = ramp(t, T.sharedIn, 0.7, EASE_OUT);
  const inB = springAt(t, T.cardB, SPRING_GENTLE);
  const drift = ramp(t, T.cardB, T.converge - T.cardB, EASE_IN_OUT);
  const conv = ramp(t, T.converge, 0.27, EASE_IN);
  const dim = ramp(t, T.sharedHead1 - 0.1, 0.4, EASE_IN_OUT);
  const bob = (phase: number) => Math.sin(t * 1.6 + phase) * 8;

  const a: CardSpec = {
    x: mix(540, 272, inA) + drift * 22,
    y: mix(1000, 955, inA) + bob(0),
    z: -conv * 520,
    ry: mix(0, 18, inA),
    scale: mix(1.95, 1, inA),
    opacity: clamp01(ramp(t, T.sharedIn - 0.02, 0.16)) * (1 - conv),
  };
  const b: CardSpec = {
    x: mix(1320, 808, inB) - drift * 22,
    y: mix(1030, 985, inB) + bob(2),
    z: mix(-360, 0, inB) - conv * 520,
    ry: mix(-48, -18, inB),
    scale: 1,
    opacity: clamp01(inB * 1.6) * (1 - conv),
  };

  const threads = ROWS.map((row, i) => {
    const p = ramp(t, T.threads + i * 0.1, 0.4, EASE_OUT);
    const from = project(a, { x: CARD_W / 2 - 20, y: row.y });
    const to = project(b, { x: -(CARD_W / 2 - 20), y: row.y });
    const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 + 26 };
    return { p, from, to, mid, lit: ramp(t, T.threads + i * 0.1 + 0.3, 0.25) };
  });
  const lit = threads.map((th) => th.lit);
  const center = { x: 540, y: 960 };
  const cardsOpacity = 1 - dim * 0.62;

  return (
    <AbsoluteFill style={{ background: `radial-gradient(80% 55% at 50% 50%, hsl(284 32% 11%), ${C.void} 80%)` }}>
      <Haze t={t} intensity={0.8} />
      <Bokeh t={t} opacity={0.5} seedShift={3} />
      <AbsoluteFill style={{ opacity: cardsOpacity, filter: `blur(${dim * 5}px)` }}>
        <Stage>
          <Placed w={CARD_W} h={CARD_H} pose={{ x: a.x, y: a.y, z: a.z, ry: a.ry, scale: a.scale }} style={{ opacity: a.opacity, filter: `blur(${mix(7, 0, inA)}px)` }}>
            <FloatingCard person={KAVYA} side="left" lit={lit} extra="Books" />
          </Placed>
          <Placed w={CARD_W} h={CARD_H} pose={{ x: b.x, y: b.y, z: b.z, ry: b.ry, scale: b.scale }} style={{ opacity: b.opacity }}>
            <FloatingCard person={SHASHANK} side="right" lit={lit} extra="Cricket" />
          </Placed>
        </Stage>
        <svg width={1080} height={1920} style={{ position: "absolute", inset: 0, overflow: "visible" }}>
          <defs>
            <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="6" result="b" />
              <feMerge>
                <feMergeNode in="b" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
          {threads.map((th, i) => {
            if (th.p <= 0) return null;
            const d = `M ${th.from.x} ${th.from.y} C ${th.from.x + 70} ${th.from.y + 10}, ${th.mid.x - 40} ${th.mid.y}, ${th.mid.x} ${th.mid.y} S ${th.to.x - 70} ${th.to.y + 10}, ${th.to.x} ${th.to.y}`;
            return (
              <path
                key={i}
                d={d}
                pathLength={1}
                fill="none"
                stroke="hsl(350 85% 74%)"
                strokeWidth={3}
                strokeLinecap="round"
                strokeDasharray="1 1"
                strokeDashoffset={1 - th.p}
                opacity={0.9 * (1 - conv)}
                filter="url(#glow)"
              />
            );
          })}
        </svg>
      </AbsoluteFill>
      {/* the shared signals: nodes that gather into one light */}
      {threads.map((th, i) => {
        const x = mix(th.mid.x, center.x, conv);
        const y = mix(th.mid.y, center.y, conv);
        const s = th.lit * (1 - dim * 0.3) + conv;
        if (s <= 0) return null;
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: x - 14,
              top: y - 14,
              width: 28,
              height: 28,
              borderRadius: "50%",
              background: "radial-gradient(circle, white 0%, hsl(350 90% 80%) 35%, hsl(350 78% 63% / 0) 70%)",
              transform: `scale(${mix(0.4, 1.3, clamp01(s))})`,
              opacity: clamp01(s),
              mixBlendMode: "screen",
            }}
          />
        );
      })}
      {conv > 0 && (
        <div
          style={{
            position: "absolute",
            left: center.x - 200,
            top: center.y - 200,
            width: 400,
            height: 400,
            borderRadius: "50%",
            background: "radial-gradient(closest-side, hsl(350 90% 85% / 0.9), hsl(350 78% 63% / 0.3) 40%, transparent)",
            transform: `scale(${mix(0.2, 1, conv)})`,
            opacity: conv,
            mixBlendMode: "screen",
          }}
        />
      )}
      <Headline t={t} start={T.sharedHead1} end={T.converge + 0.12} lines={[words("You don't start"), words("from zero.", ["zero."])]} size={104} y={850} />
      <Headline t={t} start={T.sharedHead2} end={T.converge + 0.12} lines={[words("Something in common"), words("is already there.")]} size={60} weight={500} y={1085} stagger={0.04} />
    </AbsoluteFill>
  );
}
