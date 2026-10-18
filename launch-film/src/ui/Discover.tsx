import { ChevronUp, Heart, RotateCcw, Sparkles, User, X } from "lucide-react";
import type { CSSProperties } from "react";
import { ramp, springAt, SPRING_SNAP, mix } from "../lib/anim";
import { T } from "../timing";
import { Chip, D, display, HomeIndicator, Photo, sans, SCREEN_H, SCREEN_W, StatusBar, TabBar, VerifiedSeal } from "./kit";

export const KAVYA = {
  name: "Kavya",
  age: 20,
  username: "kavya",
  program: "Computer Science",
  year: "2nd year",
  place: "MITS Gwalior · Hostel",
  bio: "I can turn a 10-minute chai break into a two-hour conversation.",
  intent: "Something real",
  interests: ["Music", "Coffee", "Movies"],
  photo: "media/kavya.jpg",
  position: "50% 28%",
};

export const SHASHANK = {
  name: "Shashank",
  age: 20,
  username: "shashank",
  program: "Computer Science",
  year: "2nd year",
  place: "MITS Gwalior · Day scholar",
  photo: "media/shashank.jpg",
  position: "50% 30%",
};

function pop(t: number, at: number): CSSProperties {
  const p = springAt(t, at, SPRING_SNAP);
  return { opacity: Math.min(1, p * 1.4), transform: `translateY(${mix(10, 0, p)}px) scale(${mix(0.9, 1, p)})` };
}

/** Discover, as the app draws it, with Kavya's card on top of the deck. */
export function DiscoverScreen({ t }: { t: number }) {
  const zoom = 1.06 - 0.06 * ramp(t, T.wake, 3.2);
  const lineIn = springAt(t, T.signal, SPRING_SNAP);
  return (
    <div style={{ position: "relative", width: SCREEN_W, height: SCREEN_H, overflow: "hidden", background: D.bg }}>
      <StatusBar />
      <div style={{ position: "absolute", top: 58, left: 16, right: 16, display: "flex", alignItems: "flex-end", justifyContent: "space-between" }}>
        <div>
          <div style={display(32, { color: D.fg, lineHeight: 1 })}>Discover</div>
          <div style={sans(12, 400, { color: D.muted, marginTop: 6 })}>MITS Gwalior · People worth knowing</div>
        </div>
        <div style={{ ...sans(14, 500, { color: D.fg }), display: "flex", alignItems: "center", gap: 6, paddingBottom: 2 }}>
          <Heart size={16} color={D.primary} fill={D.primary} /> 7 likes left
        </div>
      </div>

      {/* the card behind */}
      <div
        style={{
          position: "absolute",
          left: 16,
          right: 16,
          top: 124,
          height: 540,
          borderRadius: 28,
          background: "linear-gradient(170deg, hsl(282 20% 22%), hsl(300 18% 14%))",
          transform: "translateY(12px) scale(0.95)",
          opacity: 0.6,
        }}
      />

      {/* Kavya */}
      <div
        style={{
          position: "absolute",
          left: 16,
          right: 16,
          top: 118,
          height: 546,
          borderRadius: 28,
          overflow: "hidden",
          background: "hsl(280 22% 13%)",
          boxShadow: "0 24px 50px -18px rgba(0,0,0,0.75), inset 0 0 0 1px rgba(255,255,255,0.06)",
        }}
      >
        <div style={{ position: "absolute", inset: 0, transform: `scale(${zoom})` }}>
          <Photo src={KAVYA.photo} position={KAVYA.position} />
        </div>
        <div
          style={{
            position: "absolute",
            inset: 0,
            background: "linear-gradient(to top, rgba(0,0,0,0.88) 0%, rgba(0,0,0,0.4) 42%, transparent 68%)",
          }}
        />
        <div style={{ position: "absolute", left: 12, right: 12, top: 12, display: "flex", gap: 6 }}>
          {[0, 1, 2].map((i) => (
            <span key={i} style={{ flex: 1, height: 3, borderRadius: 99, background: i === 0 ? "white" : "rgba(255,255,255,0.3)" }} />
          ))}
        </div>

        <div style={{ position: "absolute", left: 16, right: 16, bottom: 16, color: "white" }}>
          <div style={{ padding: "0 4px" }}>
            <div style={{ display: "flex", alignItems: "baseline", gap: 7 }}>
              <span style={display(27, { color: "white" })}>{KAVYA.name},</span>
              <span style={sans(22, 400, { color: "rgba(255,255,255,0.9)" })}>{KAVYA.age}</span>
              <span style={{ alignSelf: "center" }}>
                <VerifiedSeal size={18} color="hsl(350 80% 70%)" />
              </span>
            </div>
            <div style={sans(12.5, 400, { color: "rgba(255,255,255,0.6)" })}>@{KAVYA.username}</div>
            <div style={sans(14, 500, { color: "rgba(255,255,255,0.92)", marginTop: 4 })}>
              {KAVYA.program} · {KAVYA.year}
            </div>
            <div style={sans(12, 400, { color: "rgba(255,255,255,0.65)" })}>{KAVYA.place}</div>
            <div style={display(16, { color: "rgba(255,255,255,0.95)", marginTop: 8, lineHeight: 1.3 })}>{KAVYA.bio}</div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
              <span style={pop(t, T.chipsIn)}>
                <Chip tone="outline">{KAVYA.intent}</Chip>
              </span>
              {KAVYA.interests.map((interest, i) => (
                <span key={interest} style={pop(t, T.chipsIn + 0.07 * (i + 1))}>
                  <Chip tone="glass">{interest}</Chip>
                </span>
              ))}
            </div>
            <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
              <span style={pop(t, T.sharedChip)}>
                <Chip tone="coral">
                  <Sparkles size={12} color="hsl(40 95% 75%)" /> 3 shared interests
                </Chip>
              </span>
              <span style={pop(t, T.sharedChip + 0.08)}>
                <Chip tone="coral">Same year</Chip>
              </span>
            </div>
          </div>
          <div
            style={{
              marginTop: 11,
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "10px 12px",
              borderRadius: 14,
              background: "rgba(255,255,255,0.17)",
              opacity: lineIn,
              transform: `translateY(${mix(14, 0, lineIn)}px)`,
            }}
          >
            <Sparkles size={16} color="hsl(40 95% 75%)" />
            <span style={sans(13, 500, { flex: 1, color: "white" })}>You both chose Coffee &amp; conversation</span>
            <ChevronUp size={16} color="rgba(255,255,255,0.7)" />
          </div>
        </div>
      </div>

      {/* actions */}
      <div style={{ position: "absolute", top: 676, left: 0, right: 0, display: "flex", alignItems: "center", justifyContent: "center", gap: 16 }}>
        <Round size={44}>
          <RotateCcw size={19} color={D.muted} />
        </Round>
        <Round size={58}>
          <X size={26} color={D.fg} />
        </Round>
        <div
          style={{
            width: 70,
            height: 70,
            borderRadius: "50%",
            background: "linear-gradient(150deg, hsl(350 66% 50%), hsl(6 72% 46%))",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            boxShadow: "0 14px 30px -10px hsl(350 78% 55% / 0.7)",
          }}
        >
          <Heart size={30} color="white" fill="white" />
        </div>
        <Round size={44}>
          <User size={19} color={D.fg} />
        </Round>
      </div>
      <TabBar active="Discover" />
      <HomeIndicator color="rgba(255,255,255,0.55)" />
    </div>
  );
}

function Round({ size, children }: { size: number; children: React.ReactNode }) {
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: "50%",
        background: D.card,
        boxShadow: `inset 0 0 0 1px ${D.border}`,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {children}
    </div>
  );
}
