import { AbsoluteFill, OffthreadVideo, Sequence, staticFile } from "remotion";
import { Haze } from "../fx/Atmosphere";
import { clamp01, EASE_IN_OUT, EASE_OUT, mix, ramp } from "../lib/anim";
import { Phone, PHONE_H, PHONE_W } from "../phone/Phone";
import { f, T } from "../timing";
import { Headline, words } from "../type/Headline";
import { LockScreen } from "../ui/LockScreen";
import { Grade, Placed, Stage } from "./stage";

function Footage({ src, from, to, t, push = 0.06, drift = 0 }: { src: string; from: number; to: number; t: number; push?: number; drift?: number }) {
  const p = clamp01((t - from) / (to - from));
  return (
    <Sequence from={f(from)} durationInFrames={f(to - from)} layout="none">
      <AbsoluteFill style={{ transform: `scale(${1.02 + push * p}) translateY(${drift * p}px)` }}>
        <OffthreadVideo src={staticFile(src)} muted style={{ width: "100%", height: "100%", objectFit: "cover" }} />
      </AbsoluteFill>
    </Sequence>
  );
}

/** A warm bloom that carries one light source into the next shot. */
function Flare({ t, at, x = 540, y = 960, color = "hsl(35 90% 75%)", size = 1400 }: { t: number; at: number; x?: number; y?: number; color?: string; size?: number }) {
  const up = ramp(t, at - 0.2, 0.2, EASE_IN_OUT);
  const down = ramp(t, at, 0.3, EASE_OUT);
  const a = clamp01(up - down);
  if (a <= 0) return null;
  return (
    <AbsoluteFill style={{ pointerEvents: "none", mixBlendMode: "screen" }}>
      <div
        style={{
          position: "absolute",
          left: x - size / 2,
          top: y - size / 2,
          width: size,
          height: size,
          borderRadius: "50%",
          background: `radial-gradient(closest-side, ${color}, transparent)`,
          opacity: a,
          transform: `scale(${mix(0.4, 1.2, up)})`,
        }}
      />
      <AbsoluteFill style={{ background: color, opacity: a * 0.35 }} />
    </AbsoluteFill>
  );
}

/** 0–5.7 s: campus at night, a student, a notification, a title. */
export function Hook({ t }: { t: number }) {
  const campusOut = ramp(t, T.studentIn - 0.12, 0.22);
  const studentIn = ramp(t, T.studentIn - 0.12, 0.22);
  const studentOut = ramp(t, T.lockIn - 0.08, 0.14);
  // the lock screen macro
  const lock = t >= T.lockIn - 0.1 && t < T.titleIn + 0.05;
  const lp = ramp(t, T.lockIn, T.titleIn - T.lockIn, EASE_OUT);
  const wake = ramp(t, T.lockIn - 0.02, 0.28);
  const lockOut = ramp(t, T.titleIn - 0.12, 0.12);
  return (
    <AbsoluteFill style={{ background: "#000" }}>
      {t < T.studentIn + 0.2 && (
        <AbsoluteFill style={{ opacity: 1 - campusOut }}>
          <Footage src="media/campus.mp4" from={T.campusIn} to={T.studentIn + 0.2} t={t} push={0.07} />
          <Grade />
        </AbsoluteFill>
      )}
      {t >= T.studentIn - 0.15 && t < T.lockIn + 0.05 && (
        <AbsoluteFill style={{ opacity: studentIn * (1 - studentOut) }}>
          <Footage src="media/student.mp4" from={T.studentIn - 0.15} to={T.lockIn + 0.05} t={t} push={0.05} />
          <Grade strength={0.9} />
        </AbsoluteFill>
      )}
      <Flare t={t} at={T.studentIn} y={900} color="hsl(32 90% 72%)" />

      {lock && (
        <AbsoluteFill style={{ opacity: 1 - lockOut, background: "radial-gradient(80% 60% at 50% 45%, hsl(282 40% 10%), #030205)" }}>
          <Haze t={t} intensity={0.6} />
          <Stage>
            <Placed
              w={PHONE_W}
              h={PHONE_H}
              pose={{
                x: mix(560, 520, lp),
                y: mix(1320, 1260, lp),
                z: 0,
                rx: mix(16, 11, lp),
                ry: mix(-16, -9, lp),
                rz: mix(-5, -3, lp),
                scale: mix(2.35, 2.5, lp),
              }}
            >
              <Phone screen={<LockScreen t={t} />} screenOn={wake} yaw={mix(-16, -9, lp)} glare={0.6} />
            </Placed>
          </Stage>
          {/* shallow depth of field: soften the top and bottom of the frame */}
          <AbsoluteFill
            style={{
              backdropFilter: "blur(10px)",
              WebkitMaskImage: "linear-gradient(180deg, black 0%, transparent 16%, transparent 58%, black 92%)",
              maskImage: "linear-gradient(180deg, black 0%, transparent 16%, transparent 58%, black 92%)",
            }}
          />
        </AbsoluteFill>
      )}
      {/* the student's screen wakes: its light becomes the next shot */}
      <Flare t={t} at={T.lockIn} y={1100} color="hsl(300 60% 70%)" size={1600} />

      <Headline t={t} start={T.titleIn + 0.12} end={T.discoverIn - 0.02} lines={[words("Your campus"), words("just got interesting.", ["interesting."])]} size={112} />
    </AbsoluteFill>
  );
}
