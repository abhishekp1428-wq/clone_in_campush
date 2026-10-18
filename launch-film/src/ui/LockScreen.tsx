import { Camera, Flashlight } from "lucide-react";
import { SPRING_SNAP, springAt, mix, ramp } from "../lib/anim";
import { T } from "../timing";
import { AppIcon, HomeIndicator, sans, SCREEN_H, SCREEN_W, StatusBar } from "./kit";

/** The lock screen the student sees: one quiet notification from Campüs Crush. */
export function LockScreen({ t }: { t: number }) {
  const n = springAt(t, T.notif, SPRING_SNAP);
  const glow = ramp(t, T.notif, 0.5);
  return (
    <div
      style={{
        position: "relative",
        width: SCREEN_W,
        height: SCREEN_H,
        overflow: "hidden",
        background:
          "radial-gradient(90% 55% at 20% 105%, hsl(350 70% 45% / 0.55), transparent 65%), radial-gradient(80% 50% at 90% 0%, hsl(268 45% 35% / 0.6), transparent 70%), linear-gradient(170deg, hsl(282 34% 12%), hsl(300 30% 9%) 55%, hsl(330 34% 14%))",
      }}
    >
      {/* soft abstract light in the wallpaper */}
      <div
        style={{
          position: "absolute",
          left: -80,
          top: 470,
          width: 560,
          height: 420,
          borderRadius: "50%",
          background: "radial-gradient(closest-side, hsl(350 80% 60% / 0.35), transparent)",
          filter: "blur(30px)",
        }}
      />
      <StatusBar time="" />
      <div style={{ position: "absolute", top: 92, left: 0, right: 0, textAlign: "center", color: "hsl(36 40% 96% / 0.85)" }}>
        <div style={sans(20, 500)}>Friday, 25 September</div>
        <div style={sans(104, 600, { letterSpacing: "-0.045em", lineHeight: 1, marginTop: 2, color: "hsl(36 40% 97%)" })}>
          9:42
        </div>
      </div>

      {/* the notification */}
      <div
        style={{
          position: "absolute",
          left: 12,
          right: 12,
          top: 318,
          opacity: n,
          transform: `translateY(${mix(-26, 0, n)}px) scale(${mix(0.94, 1, n)})`,
          transformOrigin: "50% 0%",
        }}
      >
        <div
          style={{
            display: "flex",
            gap: 12,
            alignItems: "center",
            padding: "14px 16px",
            borderRadius: 24,
            background: "rgba(255,255,255,0.14)",
            backdropFilter: "blur(22px) saturate(150%)",
            boxShadow: `inset 0 0 0 1px rgba(255,255,255,0.14), 0 16px 40px -14px rgba(0,0,0,0.6), 0 0 ${60 * glow}px ${
              6 * glow
            }px hsl(350 78% 63% / ${0.16 * glow})`,
          }}
        >
          <AppIcon size={40} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
              <span style={sans(15, 600, { color: "white" })}>Campüs Crush</span>
              <span style={sans(13, 400, { color: "rgba(255,255,255,0.6)" })}>now</span>
            </div>
            <div style={sans(15, 400, { color: "rgba(255,255,255,0.92)", marginTop: 1 })}>
              Something new is coming to MITS.
            </div>
          </div>
        </div>
      </div>

      <div style={{ position: "absolute", bottom: 46, left: 46, right: 46, display: "flex", justifyContent: "space-between" }}>
        {[Flashlight, Camera].map((Icon, i) => (
          <div
            key={i}
            style={{
              width: 50,
              height: 50,
              borderRadius: "50%",
              background: "rgba(255,255,255,0.14)",
              backdropFilter: "blur(16px)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon size={21} color="white" strokeWidth={2} />
          </div>
        ))}
      </div>
      <HomeIndicator />
    </div>
  );
}
