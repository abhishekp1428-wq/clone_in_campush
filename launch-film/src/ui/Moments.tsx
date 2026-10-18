import { BookHeart, CalendarHeart, Dices, Heart, type LucideIcon } from "lucide-react";
import { clamp01, mix, springAt, SPRING_SOFT } from "../lib/anim";
import { GRADIENT } from "../theme";
import { T } from "../timing";
import { D, display, kicker, sans, SCREEN_H, SCREEN_W, StatusBar } from "./kit";

const ITEMS: readonly { at: number; time: string; room: string; icon: LucideIcon; title: string; detail: string; tone: string }[] = [
  { at: T.moment1, time: "10:28 PM", room: "First Hangout", icon: CalendarHeart, title: "You both picked Coffee & conversation.", detail: "Your first hangout idea", tone: "hsl(30 80% 60%)" },
  { at: T.moment2, time: "10:03 PM", room: "Music Room", icon: Heart, title: "Same song.", detail: "“Midnight Drive” · Lumen Park", tone: "hsl(350 78% 66%)" },
  { at: T.moment3, time: "9:42 PM", room: "Games Room", icon: Dices, title: "Same answer.", detail: "Sunrise or sunset? — Sunset", tone: "hsl(38 72% 60%)" },
];

/** The Duo's shared moments: little things they did together, kept. */
export function MomentsScreen({ t }: { t: number }) {
  const head = springAt(t, T.momentsIn, SPRING_SOFT);
  return (
    <div style={{ position: "relative", width: SCREEN_W, height: SCREEN_H, overflow: "hidden", background: GRADIENT.appDark, color: D.fg }}>
      <StatusBar />
      <div style={{ position: "absolute", top: 70, left: 24, right: 24, opacity: clamp01(head * 1.3), transform: `translateY(${mix(14, 0, head)}px)` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, ...kicker(11, { color: D.primary }) }}>
          <BookHeart size={15} color={D.primary} /> Shared Moments
        </div>
        <div style={display(34, { marginTop: 10 })}>Your moments.</div>
        <div style={sans(14, 400, { color: D.muted, marginTop: 6 })}>What you&apos;ve done together, kept.</div>
      </div>

      {/* the timeline spine */}
      <div
        style={{
          position: "absolute",
          left: 44,
          top: 226,
          width: 2,
          height: 420 * clamp01(head),
          background: "linear-gradient(180deg, hsl(350 78% 66% / 0.8), hsl(350 78% 66% / 0.05))",
          borderRadius: 2,
        }}
      />
      {ITEMS.map((item, i) => {
        const p = springAt(t, item.at, SPRING_SOFT);
        const Icon = item.icon;
        return (
          <div
            key={item.title}
            style={{
              position: "absolute",
              left: 24,
              right: 20,
              top: 222 + i * 138,
              display: "flex",
              gap: 14,
              opacity: clamp01(p * 1.4),
              transform: `translateY(${mix(40, 0, p)}px) scale(${mix(0.94, 1, p)})`,
              transformOrigin: "0% 0%",
            }}
          >
            <div
              style={{
                width: 42,
                height: 42,
                borderRadius: "50%",
                flexShrink: 0,
                background: D.card,
                boxShadow: `inset 0 0 0 1.5px ${item.tone}, 0 0 24px ${item.tone}55`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon size={18} color={item.tone} />
            </div>
            <div
              style={{
                flex: 1,
                padding: "14px 16px",
                borderRadius: 20,
                background: i === 0 ? GRADIENT.duo : D.card,
                boxShadow: i === 0 ? "0 20px 40px -20px rgba(0,0,0,0.8)" : `inset 0 0 0 1px ${D.border}`,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", ...kicker(10, { color: i === 0 ? "rgba(255,255,255,0.7)" : D.muted }) }}>
                <span>{i === 0 ? "Shared moment" : item.room}</span>
                <span style={{ letterSpacing: "0.04em" }}>{item.time}</span>
              </div>
              <div style={display(i === 0 ? 20 : 19, { marginTop: 7, lineHeight: 1.18, color: "white" })}>{item.title}</div>
              <div style={sans(12.5, 400, { color: i === 0 ? "rgba(255,255,255,0.72)" : D.muted, marginTop: 5 })}>{item.detail}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
