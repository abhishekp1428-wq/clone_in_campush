import { AbsoluteFill, Img, OffthreadVideo, Sequence, staticFile } from "remotion";
import { Bokeh } from "../fx/Atmosphere";
import { DISSOLVE_SWEEP, Particles } from "../fx/Particles";
import { clamp01, EASE_IN, EASE_IN_OUT, EASE_OUT, mix, ramp } from "../lib/anim";
import { Phone, PHONE_H, PHONE_W } from "../phone/Phone";
import { C, FONT_DISPLAY, FONT_SANS } from "../theme";
import { f, T } from "../timing";
import { Headline, words } from "../type/Headline";
import { MomentsScreen } from "../ui/Moments";
import { INSIDE_SCALE } from "./SceneInside";
import { Grade, Placed, Stage } from "./stage";

/** 23.7–26.7 s: out of the screen, back to the campus it was made for. */
export function SceneReturn({ t }: { t: number }) {
  const pull = ramp(t, T.pullBack, 0.78, EASE_IN_OUT);
  const dissolve = ramp(t, T.particles, DISSOLVE_SWEEP + 0.05, EASE_IN_OUT);
  const edge = dissolve * 116 - 8;
  const scale = mix(INSIDE_SCALE, 0.42, pull);
  const campus = ramp(t, T.campusBack - 0.25, 0.6, EASE_OUT);
  const rise = ramp(t, T.campusBack, T.black - T.campusBack);
  const out = ramp(t, T.black - 0.3, 0.3, EASE_IN);
  const phoneY = mix(1050, 900, pull);
  return (
    <AbsoluteFill style={{ background: C.void }}>
      {t >= T.campusBack - 0.3 && (
        <Sequence from={f(T.campusBack - 0.3)} durationInFrames={f(T.black - T.campusBack + 0.35)} layout="none">
          <AbsoluteFill style={{ opacity: campus * (1 - out), transform: `scale(${1.08 - 0.05 * rise}) translateY(${mix(0, 30, rise)}px)` }}>
            <OffthreadVideo src={staticFile("media/friends.mp4")} muted style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            <Grade />
            <AbsoluteFill style={{ background: "radial-gradient(70% 30% at 50% 50%, rgba(6,3,10,0.55), transparent 80%)" }} />
          </AbsoluteFill>
        </Sequence>
      )}
      <Bokeh t={t} opacity={clamp01(dissolve) * (1 - campus * 0.5)} seedShift={7} />
      {t < T.particles + DISSOLVE_SWEEP + 0.1 && (
        <Stage>
          <Placed
            w={PHONE_W}
            h={PHONE_H}
            pose={{ x: 540, y: phoneY, rx: mix(0, 12, pull), ry: mix(0, -22, pull), rz: mix(0, -6, pull), scale }}
            style={
              dissolve > 0
                ? {
                    WebkitMaskImage: `linear-gradient(180deg, transparent ${edge}%, black ${edge + 8}%)`,
                    maskImage: `linear-gradient(180deg, transparent ${edge}%, black ${edge + 8}%)`,
                  }
                : undefined
            }
          >
            <Phone screen={<MomentsScreen t={t} />} rim={pull} yaw={mix(0, -22, pull)} />
          </Placed>
        </Stage>
      )}
      <AbsoluteFill style={{ opacity: 1 - out }}>
        <Particles t={t} start={T.particles} x={540} y={phoneY} w={PHONE_W * 0.42} h={PHONE_H * 0.42} />
      </AbsoluteFill>
      <Headline t={t} start={T.campusHead} end={T.black - 0.05} lines={[words("Made for your campus.", ["campus."])]} size={96} y={980} />
    </AbsoluteFill>
  );
}

/** The logo's size in the final lockup. */
const LOGO = 250;

const WORD_1 = "Campüs";
const WORD_2 = "Crush";

/** 26.7–30 s: a point of light becomes the mark, then the name. */
export function SceneReveal({ t }: { t: number }) {
  const point = ramp(t, T.point, 0.3, EASE_OUT);
  const bloom = ramp(t, T.mark, 0.5, EASE_OUT);
  const mark = ramp(t, T.mark, 0.7, EASE_OUT);
  const wm = ramp(t, T.wordmark, 0.9, EASE_OUT);
  const forMits = ramp(t, T.forMits, 0.8, EASE_OUT);
  const launching = ramp(t, T.launching, 1.0, EASE_OUT);
  const line = ramp(t, T.line, 0.9, EASE_OUT);
  const sweep = ramp(t, T.sweep, 0.7, EASE_IN_OUT);
  const fade = ramp(t, T.fadeOut, T.end - T.fadeOut, EASE_IN);
  const impact = clamp01(ramp(t, T.wordmark, 0.06) - ramp(t, T.wordmark + 0.06, 0.9, EASE_OUT));
  return (
    <AbsoluteFill style={{ background: "#050308", opacity: 1 - fade }}>
      {/* the air around the mark */}
      <div
        style={{
          position: "absolute",
          left: 540 - 700,
          top: 820 - 700,
          width: 1400,
          height: 1400,
          borderRadius: "50%",
          background: "radial-gradient(closest-side, hsl(335 60% 30% / 0.55), hsl(282 50% 16% / 0.25) 55%, transparent)",
          opacity: bloom,
          transform: `scale(${mix(0.6, 1, bloom)})`,
        }}
      />
      <AbsoluteFill style={{ background: "radial-gradient(40% 25% at 50% 45%, hsl(350 80% 70% / 0.35), transparent 70%)", opacity: impact, mixBlendMode: "screen" }} />

      {/* the point of light */}
      <div
        style={{
          position: "absolute",
          left: 540 - 60,
          top: 770 - 60,
          width: 120,
          height: 120,
          borderRadius: "50%",
          background: "radial-gradient(circle, white 0%, hsl(350 95% 82%) 18%, hsl(350 78% 63% / 0.5) 40%, transparent 70%)",
          transform: `scale(${mix(0.05, 1, point) * mix(1, 2.2, bloom)})`,
          opacity: point * (1 - mark * 0.85),
          mixBlendMode: "screen",
        }}
      />

      {/* the mark: the Campüs Crush logo, grown out of the light */}
      <div
        style={{
          position: "absolute",
          left: 540 - LOGO / 2,
          top: 770 - LOGO / 2,
          width: LOGO,
          height: LOGO,
          opacity: mark,
          transform: `scale(${mix(0.4, 1, mark)}) rotate(${mix(-8, 0, mark)}deg)`,
          filter: `blur(${mix(10, 0, mark)}px) drop-shadow(0 0 ${mix(10, 46, mark)}px hsl(340 90% 60% / ${0.55 * mark}))`,
        }}
      >
        <Img src={staticFile("media/logo.png")} style={{ width: "100%", height: "100%" }} />
        {/* the light sweep, confined to the logo's own shape */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            background: "linear-gradient(105deg, transparent 38%, rgba(255,245,248,0.85) 50%, transparent 62%)",
            backgroundSize: "260% 100%",
            backgroundPosition: `${mix(120, -20, sweep)}% 0`,
            opacity: Math.sin(sweep * Math.PI),
            WebkitMaskImage: `url(${staticFile("media/logo.png")})`,
            maskImage: `url(${staticFile("media/logo.png")})`,
            WebkitMaskSize: "100% 100%",
            maskSize: "100% 100%",
            mixBlendMode: "screen",
          }}
        />
      </div>

      {/* the wordmark: Campüs Crush, and the light that passes through it */}
      {[false, true].map((isSweep) => (
        <div
          key={String(isSweep)}
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: 920,
            textAlign: "center",
            fontFamily: FONT_DISPLAY,
            fontSize: 146,
            lineHeight: 1.05,
            color: C.warmWhite,
            letterSpacing: `${mix(0.18, -0.015, wm)}em`,
            opacity: isSweep ? Math.sin(sweep * Math.PI) : clamp01(wm * 1.3),
            filter: isSweep ? undefined : `blur(${mix(12, 0, wm)}px)`,
            transform: `scale(${mix(1.06, 1, wm)})`,
            textShadow: isSweep ? undefined : "0 0 60px hsl(350 78% 63% / 0.25)",
            ...(isSweep
              ? {
                  backgroundImage: "linear-gradient(105deg, transparent 38%, rgba(255,246,238,0.95) 50%, transparent 62%)",
                  backgroundSize: "260% 100%",
                  backgroundPosition: `${mix(120, -20, sweep)}% 0`,
                  WebkitBackgroundClip: "text",
                  backgroundClip: "text",
                  color: "transparent",
                }
              : {}),
          }}
        >
          <span>{WORD_1}</span>{" "}
          <span style={{ fontStyle: "italic", color: isSweep ? "transparent" : C.coral }}>{WORD_2}</span>
        </div>
      ))}

      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 1090,
          textAlign: "center",
          fontFamily: FONT_SANS,
          fontWeight: 500,
          fontSize: 46,
          letterSpacing: "-0.01em",
          color: "hsl(36 40% 96% / 0.9)",
          opacity: forMits,
          transform: `translateY(${mix(16, 0, forMits)}px)`,
        }}
      >
        for MITS
      </div>
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 1180,
          textAlign: "center",
          fontFamily: FONT_SANS,
          fontWeight: 600,
          fontSize: 26,
          textTransform: "uppercase",
          letterSpacing: `${mix(0.12, 0.42, launching)}em`,
          color: C.coralSoft,
          opacity: clamp01(launching * 1.4),
        }}
      >
        Launching soon
      </div>
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 1250,
          textAlign: "center",
          fontFamily: FONT_DISPLAY,
          fontStyle: "italic",
          fontSize: 44,
          color: "hsl(36 40% 96% / 0.78)",
          opacity: line,
          filter: `blur(${mix(6, 0, line)}px)`,
          transform: `translateY(${mix(12, 0, line)}px)`,
        }}
      >
        Meet someone worth knowing.
      </div>
    </AbsoluteFill>
  );
}
