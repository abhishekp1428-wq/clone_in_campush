import { Heart } from "lucide-react";
import { mix, ramp, springAt, SPRING_SNAP, SPRING_SOFT } from "../lib/anim";
import { GRADIENT } from "../theme";
import { T } from "../timing";
import { KAVYA, SHASHANK } from "./Discover";
import { Avatar, display, sans, SCREEN_H, SCREEN_W } from "./kit";

const CHIPS = ["3 shared interests", "Same year", "Coffee & conversation"];

/** The Match Moment (frontend/src/landing/screens/MatchScreen.tsx), frame by frame. */
export function MatchScreen({ t }: { t: number }) {
  const left = springAt(t, T.matchIn + 0.05, SPRING_SOFT);
  const right = springAt(t, T.matchIn + 0.05, SPRING_SOFT);
  const heart = springAt(t, T.matchIn + 0.42, SPRING_SNAP);
  const title = ramp(t, T.matchedText, 0.7);
  const common = ramp(t, T.commonText, 0.6);
  const button = springAt(t, T.button, SPRING_SOFT);
  const press = ramp(t, T.tap - 0.08, 0.08) - ramp(t, T.tap, 0.14);
  const pulse = ramp(t, T.matchIn, 1.1);
  return (
    <div
      style={{
        position: "relative",
        width: SCREEN_W,
        height: SCREEN_H,
        overflow: "hidden",
        background: GRADIENT.duo,
        color: "white",
        textAlign: "center",
      }}
    >
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: 90,
          width: 420,
          height: 420,
          marginLeft: -210,
          borderRadius: "50%",
          background: "radial-gradient(closest-side, hsl(350 78% 63% / 0.55), transparent)",
          transform: `scale(${mix(0.6, 1.15, pulse)})`,
          opacity: mix(1, 0.7, pulse),
        }}
      />
      <div style={{ position: "absolute", left: 0, right: 0, top: 200 }}>
        <div style={{ position: "relative", width: 256, height: 160, margin: "0 auto" }}>
          <div
            style={{
              position: "absolute",
              left: 16,
              top: 8,
              transform: `translateX(${mix(-80, 0, left)}px) rotate(${mix(-16, -6, left)}deg)`,
              opacity: Math.min(1, left * 1.6),
            }}
          >
            <Avatar src={SHASHANK.photo} size={144} ring={4} ringColor="rgba(255,255,255,0.92)" position={SHASHANK.position} />
          </div>
          <div
            style={{
              position: "absolute",
              right: 16,
              top: 8,
              transform: `translateX(${mix(80, 0, right)}px) rotate(${mix(16, 6, right)}deg)`,
              opacity: Math.min(1, right * 1.6),
            }}
          >
            <Avatar src={KAVYA.photo} size={144} ring={4} ringColor="rgba(255,255,255,0.92)" position={KAVYA.position} />
          </div>
          <div
            style={{
              position: "absolute",
              left: "50%",
              bottom: -6,
              width: 56,
              height: 56,
              marginLeft: -28,
              borderRadius: "50%",
              background: "white",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              transform: `scale(${heart})`,
              boxShadow: "0 12px 30px -8px rgba(0,0,0,0.5)",
            }}
          >
            <Heart size={27} color="hsl(350 78% 63%)" fill="hsl(350 78% 63%)" />
          </div>
        </div>

        <div
          style={{
            ...display(46, { lineHeight: 1 }),
            marginTop: 38,
            opacity: title,
            transform: `translateY(${mix(14, 0, title)}px)`,
            filter: `blur(${mix(6, 0, title)}px)`,
          }}
        >
          You matched.
        </div>
        <div style={{ ...sans(15.5, 400, { color: "rgba(255,255,255,0.78)" }), marginTop: 12, opacity: common }}>
          3 things you already have in common
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 7, marginTop: 14, padding: "0 28px" }}>
          {CHIPS.map((chip, i) => {
            const p = springAt(t, T.matchChips + i * 0.1, SPRING_SNAP);
            return (
              <span
                key={chip}
                style={{
                  ...sans(12.5, 500),
                  padding: "6px 12px",
                  borderRadius: 999,
                  background: "rgba(255,255,255,0.15)",
                  opacity: Math.min(1, p * 1.5),
                  transform: `translateY(${mix(8, 0, p)}px)`,
                }}
              >
                {chip}
              </span>
            );
          })}
        </div>
        <div
          style={{
            margin: "34px 32px 0",
            height: 50,
            borderRadius: 999,
            background: "white",
            color: "hsl(280 22% 13%)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            ...sans(15, 600),
            opacity: Math.min(1, button * 1.4),
            transform: `translateY(${mix(12, 0, button)}px) scale(${1 - press * 0.05})`,
            boxShadow: "0 18px 40px -16px rgba(0,0,0,0.6)",
          }}
        >
          Start your Duo →
        </div>
        <div style={{ ...sans(13.5, 400, { color: "rgba(255,255,255,0.7)" }), marginTop: 14, opacity: Math.min(1, button * 1.4) }}>
          Keep discovering
        </div>
      </div>
    </div>
  );
}
