// Shared pieces of the Campüs Crush interface, redrawn from the app's own
// components (frontend/src/components) in its dark palette. Everything here is
// drawn in the phone's logical pixels (a 390 × 844 screen).
import { Compass, Feather, Heart, User, type LucideIcon } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { Img, staticFile } from "remotion";
import { FONT_DISPLAY, FONT_SANS } from "../theme";

export const SCREEN_W = 390;
export const SCREEN_H = 844;

/** The app's dark theme tokens (frontend/src/index.css `.dark`). */
export const D = {
  bg: "hsl(280 22% 9%)",
  card: "hsl(280 22% 12%)",
  cardHi: "hsl(280 20% 15%)",
  fg: "hsl(36 40% 96%)",
  muted: "hsl(36 20% 70%)",
  border: "hsl(280 16% 22%)",
  primary: "hsl(350 78% 66%)",
  primarySoft: "hsl(350 78% 66% / 0.14)",
  plum: "hsl(276 38% 72%)",
  gold: "hsl(38 72% 60%)",
} as const;

export const display = (size: number, extra: CSSProperties = {}): CSSProperties => ({
  fontFamily: FONT_DISPLAY,
  fontSize: size,
  lineHeight: 1.05,
  fontWeight: 400,
  letterSpacing: "-0.01em",
  ...extra,
});

export const sans = (size: number, weight = 400, extra: CSSProperties = {}): CSSProperties => ({
  fontFamily: FONT_SANS,
  fontSize: size,
  fontWeight: weight,
  lineHeight: 1.3,
  ...extra,
});

export const kicker = (size = 11, extra: CSSProperties = {}): CSSProperties => ({
  fontFamily: FONT_SANS,
  fontSize: size,
  fontWeight: 600,
  letterSpacing: "0.16em",
  textTransform: "uppercase",
  ...extra,
});

/** The Campüs Crush app icon: the logo on a soft white tile. */
export function AppIcon({ size = 40 }: { size?: number }) {
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.24,
        background: "linear-gradient(160deg, #ffffff, hsl(350 60% 96%))",
        boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.04)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
        overflow: "hidden",
      }}
    >
      <Img src={staticFile("media/logo.png")} style={{ width: size * 0.8, height: size * 0.8 }} />
    </div>
  );
}

/** The heart-and-mortarboard mark (frontend/src/components/brand/Logo.tsx). */
export function LogoMark({ size = 40, radius = 0.28, glow = 0 }: { size?: number; radius?: number; glow?: number }) {
  return (
    <div
      style={{
        position: "relative",
        width: size,
        height: size,
        borderRadius: size * radius,
        background: "linear-gradient(160deg, hsl(280 22% 13%), hsl(285 28% 20%))",
        boxShadow: `inset 0 0 0 ${Math.max(1, size / 40)}px rgba(255,255,255,0.1)${
          glow > 0 ? `, 0 0 ${size * 0.8}px ${size * 0.1}px hsl(350 78% 63% / ${0.45 * glow})` : ""
        }`,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
      }}
    >
      <MarkGlyph size={size * 0.68} />
    </div>
  );
}

export function MarkGlyph({ size, heart = "hsl(36 60% 99%)" }: { size: number; heart?: string }) {
  return (
    <svg viewBox="0 0 100 100" width={size} height={size}>
      <path
        d="M50 90 C 28 71 13 57 13 40 C 13 28.5 21.5 20 32 20 C 39.5 20 46.5 24.5 50 31 C 53.5 24.5 60.5 20 68 20 C 78.5 20 87 28.5 87 40 C 87 57 72 71 50 90 Z"
        fill={heart}
      />
      <path d="M50 7 L79 18.5 50 30 21 18.5 Z" fill="hsl(38 72% 56%)" />
      <path d="M38 26.5 v9 c 0 4 5.4 7 12 7 s 12 -3 12 -7 v-9 l -12 4.5 Z" fill="hsl(38 60% 46%)" />
      <path d="M79 18.5 v13" stroke="hsl(38 72% 56%)" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="79" cy="34.5" r="2.8" fill="hsl(38 72% 56%)" />
    </svg>
  );
}

/** The rose verified seal (frontend/src/components/ui/Bits.tsx). */
export function VerifiedSeal({ size = 17, color = "hsl(350 78% 66%)" }: { size?: number; color?: string }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} style={{ flexShrink: 0 }}>
      <path
        fill={color}
        d="M12 1.5l2.6 1.9 3.2-.3 1 3 2.6 1.9-1 3 1 3-2.6 1.9-1 3-3.2-.3L12 22.5l-2.6-1.9-3.2.3-1-3L2.6 16l1-3-1-3 2.6-1.9 1-3 3.2.3z"
      />
      <path fill="white" d="M8.5 12.2l2.3 2.3 4.7-4.7-1.1-1.1-3.6 3.6-1.2-1.2z" />
    </svg>
  );
}

export function Photo({ src, style, position = "50% 30%" }: { src: string; style?: CSSProperties; position?: string }) {
  return (
    <Img
      src={staticFile(src)}
      style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: position, display: "block", ...style }}
    />
  );
}

export function Avatar({ src, size, ring = 0, ringColor = "white", position }: {
  src: string;
  size: number;
  ring?: number;
  ringColor?: string;
  position?: string;
}) {
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: "50%",
        overflow: "hidden",
        boxShadow: ring ? `0 0 0 ${ring}px ${ringColor}` : undefined,
        flexShrink: 0,
      }}
    >
      <Photo src={src} position={position} />
    </div>
  );
}

export function Chip({ children, tone = "glass", style }: {
  children: ReactNode;
  tone?: "glass" | "outline" | "coral" | "muted" | "shared";
  style?: CSSProperties;
}) {
  const tones: Record<string, CSSProperties> = {
    glass: { background: "rgba(255,255,255,0.18)", color: "white" },
    outline: { color: "white", boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.5)", fontWeight: 600 },
    coral: { background: "hsl(350 78% 63% / 0.22)", color: "hsl(350 90% 86%)", boxShadow: "inset 0 0 0 1px hsl(350 78% 70% / 0.45)" },
    muted: { background: D.cardHi, color: D.fg },
    shared: { background: "rgba(255,255,255,0.14)", color: "white", fontWeight: 600 },
  };
  return (
    <span
      style={{
        ...sans(12, 500),
        display: "inline-flex",
        alignItems: "center",
        gap: 5,
        padding: "5px 10px",
        borderRadius: 999,
        whiteSpace: "nowrap",
        ...tones[tone],
        ...style,
      }}
    >
      {children}
    </span>
  );
}

export function StatusBar({ time = "9:42", color = "white" }: { time?: string; color?: string }) {
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        top: 0,
        height: 54,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "6px 32px 0 40px",
        color,
        ...sans(16, 600, { letterSpacing: "-0.01em" }),
        zIndex: 5,
      }}
    >
      <span>{time}</span>
      <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <SignalGlyph color={color} />
        <WifiGlyph color={color} />
        <BatteryGlyph color={color} />
      </span>
    </div>
  );
}

function SignalGlyph({ color }: { color: string }) {
  return (
    <svg width="18" height="12" viewBox="0 0 18 12">
      {[0, 1, 2, 3].map((i) => (
        <rect key={i} x={i * 4.6} y={9 - i * 3} width="3.2" height={3 + i * 3} rx="1" fill={color} />
      ))}
    </svg>
  );
}

function WifiGlyph({ color }: { color: string }) {
  return (
    <svg width="16" height="12" viewBox="0 0 16 12">
      <path d="M8 11.2l2.3-2.6a3.3 3.3 0 0 0-4.6 0z" fill={color} />
      <path d="M3.6 6.7a6.2 6.2 0 0 1 8.8 0l-1.3 1.4a4.4 4.4 0 0 0-6.2 0z" fill={color} />
      <path d="M1 3.9a9.9 9.9 0 0 1 14 0l-1.3 1.4a8 8 0 0 0-11.4 0z" fill={color} />
    </svg>
  );
}

function BatteryGlyph({ color }: { color: string }) {
  return (
    <svg width="27" height="13" viewBox="0 0 27 13">
      <rect x="0.5" y="0.5" width="22" height="12" rx="3.6" fill="none" stroke={color} strokeOpacity="0.45" />
      <rect x="2" y="2" width="17" height="9" rx="2.2" fill={color} />
      <path d="M24 4.3v4.4a2.3 2.3 0 0 0 0-4.4z" fill={color} fillOpacity="0.45" />
    </svg>
  );
}

const TABS: readonly { label: string; icon: LucideIcon }[] = [
  { label: "Discover", icon: Compass },
  { label: "Matches", icon: Heart },
  { label: "Confessions", icon: Feather },
  { label: "Profile", icon: User },
];

/** The app's floating four-tab bar: Discover · Matches · Confessions · Profile. */
export function TabBar({ active }: { active: string }) {
  return (
    <div
      style={{
        position: "absolute",
        left: 12,
        right: 12,
        bottom: 26,
        height: 68,
        display: "flex",
        borderRadius: 24,
        background: D.card,
        boxShadow: `inset 0 0 0 1px ${D.border}, 0 18px 40px -12px rgba(0,0,0,0.6)`,
        padding: "0 12px",
      }}
    >
      {TABS.map(({ label, icon: Icon }) => {
        const on = label === active;
        return (
          <div key={label} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 3 }}>
            <div
              style={{
                width: 48,
                height: 34,
                borderRadius: 999,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background: on ? "hsl(350 78% 66% / 0.16)" : "transparent",
              }}
            >
              <Icon size={21} color={on ? D.primary : D.muted} strokeWidth={2} />
            </div>
            <span style={sans(10.5, 500, { color: on ? D.fg : D.muted })}>{label}</span>
          </div>
        );
      })}
    </div>
  );
}

export function HomeIndicator({ color = "rgba(255,255,255,0.8)" }: { color?: string }) {
  return (
    <div
      style={{
        position: "absolute",
        bottom: 8,
        left: "50%",
        width: 134,
        height: 5,
        marginLeft: -67,
        borderRadius: 99,
        background: color,
      }}
    />
  );
}
