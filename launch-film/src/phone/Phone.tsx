import type { ReactNode } from "react";
import { SCREEN_H, SCREEN_W } from "../ui/kit";

export const BEZEL = 14;
export const PHONE_W = SCREEN_W + BEZEL * 2; // 418
export const PHONE_H = SCREEN_H + BEZEL * 2; // 872
const R = 64;
const SCREEN_R = 52;
const DEPTH = 46;
const LAYERS = 23;

interface PhoneProps {
  screen: ReactNode;
  /** 0 = screen off (black glass), 1 = fully lit. */
  screenOn?: number;
  /** How much the rim of the frame catches the light (0–1). */
  rim?: number;
  /** The phone's current yaw, so reflections slide across the glass as it turns. */
  yaw?: number;
  /** Extra light on the screen glass (0–1): a studio reflection passing. */
  glare?: number;
}

/**
 * A titanium phone built from layers in 3D: a polished frame, black glass,
 * the screen, the island, and a stack of edge layers that give it real
 * thickness when it turns. The screen shows live UI, drawn at 390 × 844.
 */
export function Phone({ screen, screenOn = 1, rim = 1, yaw = 0, glare = 0.5 }: PhoneProps) {
  const angle = 115 + yaw * 2.2;
  const shift = yaw * 7;
  return (
    <div style={{ position: "relative", width: PHONE_W, height: PHONE_H, transformStyle: "preserve-3d" }}>
      {/* thickness: edge layers stepping back */}
      {Array.from({ length: LAYERS }, (_, i) => {
        const k = i / (LAYERS - 1);
        const light = 30 - k * 20;
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              inset: 0,
              borderRadius: R,
              transform: `translateZ(${-(i + 1) * (DEPTH / LAYERS)}px)`,
              background: `linear-gradient(${angle}deg, hsl(285 8% ${light + 14}%), hsl(285 10% ${light * 0.5}%) 30%, hsl(285 8% ${light + 6}%) 55%, hsl(285 10% ${light * 0.45}%) 80%, hsl(285 8% ${light + 10}%))`,
            }}
          />
        );
      })}

      {/* front: the polished frame band */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          borderRadius: R,
          background: `linear-gradient(${angle}deg, #6a6271 0%, #221e27 16%, #4d4555 38%, #151218 58%, #443c4b 80%, #1b181f 100%)`,
          boxShadow: `0 0 0 1px rgba(255,255,255,${0.05 + 0.1 * rim})`,
        }}
      />
      {/* specular rim catching the key light */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          borderRadius: R,
          padding: 2,
          background: `linear-gradient(${angle - 40}deg, rgba(255,235,245,${0.75 * rim}) 0%, transparent 22%, transparent 70%, hsl(350 80% 70% / ${0.55 * rim}) 100%)`,
          WebkitMask: "linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)",
          WebkitMaskComposite: "xor",
          maskComposite: "exclude",
        }}
      />
      {/* black glass around the display */}
      <div style={{ position: "absolute", inset: 4, borderRadius: R - 4, background: "#040306" }} />

      {/* the display */}
      <div
        style={{
          position: "absolute",
          left: BEZEL,
          top: BEZEL,
          width: SCREEN_W,
          height: SCREEN_H,
          borderRadius: SCREEN_R,
          overflow: "hidden",
          background: "#000",
        }}
      >
        <div style={{ position: "absolute", inset: 0, opacity: screenOn }}>{screen}</div>
        {/* display off: dark glass */}
        <div style={{ position: "absolute", inset: 0, background: "#020104", opacity: 1 - screenOn }} />
        {/* the island */}
        <div
          style={{
            position: "absolute",
            top: 11,
            left: "50%",
            width: 122,
            height: 35,
            marginLeft: -61,
            borderRadius: 20,
            background: "#000",
            boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.04)",
          }}
        >
          <div style={{ position: "absolute", right: 14, top: 11, width: 12, height: 12, borderRadius: "50%", background: "radial-gradient(circle at 35% 35%, #1b2a44, #07090f 70%)" }} />
        </div>
        {/* glass: a soft studio reflection that slides as the phone turns */}
        <div
          style={{
            position: "absolute",
            inset: -40,
            background: `linear-gradient(118deg, transparent 32%, rgba(255,255,255,${0.035 + 0.07 * glare}) 44%, rgba(255,255,255,${0.02 + 0.03 * glare}) 50%, transparent 62%)`,
            transform: `translateX(${shift}px)`,
            mixBlendMode: "screen",
          }}
        />
        <div style={{ position: "absolute", inset: 0, borderRadius: SCREEN_R, boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.05)" }} />
      </div>

      {/* side keys on the frame edge */}
      {[
        { top: 170, h: 30, left: -3 },
        { top: 228, h: 58, left: -3 },
        { top: 300, h: 58, left: -3 },
        { top: 250, h: 90, left: PHONE_W - 1 },
      ].map((key, i) => (
        <div
          key={i}
          style={{
            position: "absolute",
            left: key.left,
            top: key.top,
            width: 4,
            height: key.h,
            borderRadius: 3,
            transform: `translateZ(${-DEPTH / 2}px)`,
            background: "linear-gradient(90deg, #2a2530, #5b5461, #2a2530)",
          }}
        />
      ))}
    </div>
  );
}
