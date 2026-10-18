import { AbsoluteFill, Audio, getStaticFiles, staticFile, useCurrentFrame } from "remotion";
import { Vignette } from "./fx/Atmosphere";
import { Grain } from "./fx/Grain";
import { loadFonts } from "./fonts";
import { ramp } from "./lib/anim";
import { Hook } from "./scenes/Hook";
import { SceneDiscover } from "./scenes/SceneDiscover";
import { SceneInside } from "./scenes/SceneInside";
import { SceneReturn, SceneReveal } from "./scenes/SceneOutro";
import { SceneShared } from "./scenes/SceneShared";
import { FPS, T } from "./timing";

loadFonts();

const hasScore = () => getStaticFiles().some((file) => file.name === "audio/score.wav");

/** Campüs Crush — for MITS. One continuous 30-second movement. */
export function Film() {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const between = (a: number, b: number) => t >= a && t < b;
  return (
    <AbsoluteFill style={{ background: "#000" }}>
      {between(0, T.discoverIn + 0.02) && <Hook t={t} />}
      {between(T.discoverIn - 0.02, T.sharedIn + 0.2) && <SceneDiscover t={t} />}
      {between(T.sharedIn - 0.08, T.matchIn + 0.4) && (
        <AbsoluteFill style={{ opacity: ramp(t, T.sharedIn - 0.08, 0.18) }}>
          <SceneShared t={t} />
        </AbsoluteFill>
      )}
      {between(T.matchIn - 0.08, T.pullBack + 0.02) && <SceneInside t={t} />}
      {between(T.pullBack, T.black + 0.02) && <SceneReturn t={t} />}
      {between(T.black, T.end + 0.1) && <SceneReveal t={t} />}

      <Vignette strength={0.55} />
      <Grain opacity={0.065} />
      {hasScore() && <Audio src={staticFile("audio/score.wav")} />}
    </AbsoluteFill>
  );
}
