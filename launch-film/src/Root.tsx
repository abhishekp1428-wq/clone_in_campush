import { Composition } from "remotion";
import { Film } from "./Film";
import { DURATION_S, FPS } from "./timing";

export function RemotionRoot() {
  return (
    <>
      <Composition id="CampusCrushLaunch" component={Film} durationInFrames={DURATION_S * FPS} fps={FPS} width={1080} height={1920} />
    </>
  );
}
