import type { CSSProperties } from "react";
import { AbsoluteFill } from "remotion";
import { clamp01, EASE_IN, EASE_OUT, mix, ramp } from "../lib/anim";
import { C, FONT_DISPLAY, FONT_SANS } from "../theme";

export interface Word {
  text: string;
  /** Emphasis: the brand's italic serif in soft coral. */
  em?: boolean;
}

interface HeadlineProps {
  t: number;
  start: number;
  end: number;
  lines: Word[][];
  size?: number;
  /** Vertical centre of the block, in frame pixels. */
  y?: number;
  stagger?: number;
  weight?: number;
  color?: string;
  shadow?: boolean;
}

/**
 * Editorial headline: each word rises out of its own mask, sharpening as it
 * lands; the block leaves as one, drifting up and softening.
 */
export function Headline({
  t,
  start,
  end,
  lines,
  size = 104,
  y = 960,
  stagger = 0.055,
  weight = 600,
  color = C.warmWhite,
  shadow = true,
}: HeadlineProps) {
  if (t < start - 0.05 || t > end + 0.05) return null;
  const out = ramp(t, end - 0.38, 0.38, EASE_IN);
  let index = 0;
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <div
        style={{
          position: "absolute",
          left: 70,
          right: 70,
          top: y,
          transform: `translateY(-50%) translateY(${mix(0, -26, out)}px)`,
          textAlign: "center",
          opacity: 1 - out,
          filter: `blur(${mix(0, 10, out)}px)`,
          letterSpacing: `${mix(-0.035, -0.02, out)}em`,
        }}
      >
        {lines.map((line, li) => (
          <div key={li} style={{ display: "block", lineHeight: 1.04 }}>
            {line.map((word, wi) => {
              const p = ramp(t, start + index++ * stagger, 0.85, EASE_OUT);
              const style: CSSProperties = word.em
                ? {
                    fontFamily: FONT_DISPLAY,
                    fontStyle: "italic",
                    fontWeight: 400,
                    color: C.coralSoft,
                    letterSpacing: "-0.02em",
                  }
                : { fontFamily: FONT_SANS, fontWeight: weight, color };
              return (
                <span
                  key={wi}
                  style={{
                    display: "inline-block",
                    overflow: "hidden",
                    fontSize: word.em ? size * 1.06 : size,
                    padding: "0.1em 0.08em 0.18em",
                    margin: `-0.1em ${wi < line.length - 1 ? "0.14em" : "-0.08em"} -0.18em -0.08em`,
                    verticalAlign: "top",
                  }}
                >
                  <span
                    style={{
                      display: "inline-block",
                      transform: `translateY(${mix(105, 0, p)}%)`,
                      opacity: clamp01(p * 1.6),
                      filter: `blur(${mix(8, 0, p)}px)`,
                      textShadow: shadow
                        ? word.em
                          ? "0 0 48px hsl(350 78% 63% / 0.45)"
                          : "0 4px 40px rgba(0,0,0,0.55)"
                        : undefined,
                      ...style,
                    }}
                  >
                    {word.text}
                  </span>
                </span>
              );
            })}
          </div>
        ))}
      </div>
    </AbsoluteFill>
  );
}

/** Small uppercase label whose tracking opens as it appears. */
export function Kicker({ t, start, end, text, y, size = 28, color = C.coralSoft }: {
  t: number;
  start: number;
  end: number;
  text: string;
  y: number;
  size?: number;
  color?: string;
}) {
  if (t < start || t > end) return null;
  const p = ramp(t, start, 0.9);
  const out = ramp(t, end - 0.3, 0.3, EASE_IN);
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        top: y,
        textAlign: "center",
        fontFamily: FONT_SANS,
        fontWeight: 600,
        fontSize: size,
        textTransform: "uppercase",
        letterSpacing: `${mix(0.12, 0.34, p)}em`,
        color,
        opacity: clamp01(p * 1.5) * (1 - out),
      }}
    >
      {text}
    </div>
  );
}

export const words = (text: string, em: readonly string[] = []): Word[] =>
  text.split(" ").map((w) => ({ text: w, em: em.includes(w) }));
