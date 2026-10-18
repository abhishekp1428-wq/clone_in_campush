import { useLayoutEffect, useRef } from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { mulberry32 } from "../lib/random";

const W = 540;
const H = 960;

/** Fine film grain, new every frame, deterministic per frame. */
export function Grain({ opacity = 0.06 }: { opacity?: number }) {
  const frame = useCurrentFrame();
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const image = ctx.createImageData(W, H);
    const rand = mulberry32(frame * 7919 + 17);
    const data = image.data;
    for (let i = 0; i < data.length; i += 4) {
      const v = Math.floor(rand() * 255);
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 255;
    }
    ctx.putImageData(image, 0, 0);
  }, [frame]);
  return (
    <AbsoluteFill style={{ opacity, mixBlendMode: "overlay", pointerEvents: "none" }}>
      <canvas ref={ref} width={W} height={H} style={{ width: "100%", height: "100%", imageRendering: "auto" }} />
    </AbsoluteFill>
  );
}
