import { AbsoluteFill } from "remotion";
import { Beam, Bokeh, Haze } from "../fx/Atmosphere";
import { EASE_IN, EASE_IN_OUT, EASE_OUT, mix, ramp } from "../lib/anim";
import { Phone, PHONE_H, PHONE_W } from "../phone/Phone";
import { C } from "../theme";
import { T } from "../timing";
import { Headline, words } from "../type/Headline";
import { DiscoverScreen } from "../ui/Discover";
import { Placed, Stage } from "./stage";

/** 5.7–9.3 s: the phone rises out of the dark and Discover wakes. */
export function SceneDiscover({ t }: { t: number }) {
  const emerge = ramp(t, T.discoverIn, 0.95, EASE_OUT);
  const orbit = ramp(t, T.wake, T.sharedIn - T.wake, EASE_IN_OUT);
  const wake = ramp(t, T.wake, 0.32);
  const focus = ramp(t, T.discoverHead - 0.1, 0.45, EASE_IN_OUT);
  // push through the card into the next scene
  const through = ramp(t, T.sharedIn - 0.35, 0.45, EASE_IN);
  const yaw = mix(-38, -12, emerge) + mix(0, 16, orbit);
  const rim = ramp(t, T.discoverIn + 0.05, 0.7);
  return (
    <AbsoluteFill style={{ background: `radial-gradient(90% 60% at 50% 42%, hsl(282 34% 11%), ${C.void} 75%)` }}>
      <Beam opacity={0.22 * emerge} x={380} angle={-14} />
      <Haze t={t} intensity={0.7} />
      <Bokeh t={t} opacity={0.55} />
      {/* soft coral light behind the phone */}
      <div
        style={{
          position: "absolute",
          left: 540 - 520,
          top: 1000 - 620,
          width: 1040,
          height: 1240,
          borderRadius: "50%",
          background: "radial-gradient(closest-side, hsl(335 55% 32% / 0.55), transparent)",
          opacity: emerge * (1 - through),
          filter: "blur(20px)",
        }}
      />
      <AbsoluteFill style={{ filter: `blur(${focus * 9 + through * 6}px) brightness(${1 - focus * 0.45})` }}>
        <Stage>
          <Placed
            w={PHONE_W}
            h={PHONE_H}
            pose={{
              x: 540 + mix(40, 0, emerge),
              y: mix(1150, 1000, emerge) - through * 40,
              z: mix(-700, 0, emerge) + through * 900,
              rx: mix(18, 5, emerge) - orbit * 3,
              ry: yaw,
              rz: mix(-8, -1.5, emerge),
              scale: mix(1.55, 1.72, orbit) + through * 0.6,
            }}
            style={{ opacity: Math.min(1, emerge * 1.8) * (1 - ramp(t, T.sharedIn - 0.05, 0.18)) }}
          >
            <Phone screen={<DiscoverScreen t={t} />} screenOn={wake} rim={rim} yaw={yaw} glare={0.4 + 0.6 * (1 - wake)} />
          </Placed>
        </Stage>
      </AbsoluteFill>
      <Headline t={t} start={T.discoverHead + 0.1} end={T.sharedIn + 0.05} lines={[words("Discover people,", ["people,"]), words("not profiles.")]} size={108} />
    </AbsoluteFill>
  );
}
