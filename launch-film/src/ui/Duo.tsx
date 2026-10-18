import {
  ArrowLeft,
  CalendarHeart,
  Check,
  Dices,
  Headphones,
  Lock,
  MessageCircle,
  MessageCircleQuestion,
  Sparkles,
  Sunrise,
  Sunset,
  X,
  type LucideIcon,
} from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { clamp01, mix, ramp, springAt, SPRING_SNAP, SPRING_SOFT } from "../lib/anim";
import { GRADIENT } from "../theme";
import { T } from "../timing";
import { KAVYA, SHASHANK } from "./Discover";
import { Avatar, D, display, kicker, sans, SCREEN_H, SCREEN_W, StatusBar } from "./kit";

const screen: CSSProperties = { position: "relative", width: SCREEN_W, height: SCREEN_H, overflow: "hidden", color: "white" };

export const ROOM_TILES: readonly { id: string; title: string; headline: string; bg: string; icon: LucideIcon; x: number; y: number }[] = [
  { id: "music", title: "Music Room", headline: "Listen together.", bg: GRADIENT.roomMusic, icon: Headphones, x: 16, y: 358 },
  { id: "games", title: "Games Room", headline: "Play together.", bg: GRADIENT.roomGames, icon: Dices, x: 203, y: 358 },
  { id: "questions", title: "Questions Room", headline: "Let's talk about something.", bg: GRADIENT.roomQuestions, icon: MessageCircleQuestion, x: 16, y: 496 },
  { id: "hangout", title: "First Hangout", headline: "Build your first hangout.", bg: GRADIENT.roomHangout, icon: CalendarHeart, x: 203, y: 496 },
];
export const TILE_W = 171;
export const TILE_H = 126;

function rise(t: number, at: number, distance = 14): CSSProperties {
  const p = springAt(t, at, SPRING_SOFT);
  return { opacity: clamp01(p * 1.3), transform: `translateY(${mix(distance, 0, p)}px)` };
}

/** A Duo's home: the two of them, what they share, rooms to go into. */
export function DuoHome({ t }: { t: number }) {
  const base = T.duoIn;
  return (
    <div style={{ ...screen, background: GRADIENT.appDark }}>
      <StatusBar />
      <div style={{ position: "absolute", top: 62, left: 20, right: 20, display: "flex", alignItems: "center", gap: 12, ...rise(t, base + 0.05) }}>
        <div style={{ width: 40, height: 40, borderRadius: "50%", background: D.card, boxShadow: `inset 0 0 0 1px ${D.border}`, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <ArrowLeft size={17} color={D.fg} />
        </div>
        <div style={{ display: "flex" }}>
          <Avatar src={KAVYA.photo} size={40} ring={2} ringColor={D.bg} position={KAVYA.position} />
          <div style={{ marginLeft: -12 }}>
            <Avatar src={SHASHANK.photo} size={40} ring={2} ringColor={D.bg} position={SHASHANK.position} />
          </div>
        </div>
        <div>
          <div style={display(19, { color: D.fg, lineHeight: 1.1 })}>Kavya &amp; Shashank</div>
          <div style={kicker(10, { color: D.primary, marginTop: 3 })}>Your Duo</div>
        </div>
      </div>

      <div
        style={{
          position: "absolute",
          top: 128,
          left: 16,
          right: 16,
          borderRadius: 26,
          padding: 20,
          background: GRADIENT.duo,
          boxShadow: "0 24px 50px -24px rgba(0,0,0,0.8)",
          ...rise(t, base + 0.15),
        }}
      >
        <div style={kicker(10.5, { color: "rgba(255,255,255,0.65)" })}>Your Duo is just getting started</div>
        <div style={display(25, { marginTop: 8, lineHeight: 1.12 })}>You have a few things in common.</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 12 }}>
          {["3 shared interests", "Same year", "Coffee & conversation"].map((c) => (
            <span key={c} style={{ ...sans(11.5, 500), padding: "4px 10px", borderRadius: 99, background: "rgba(255,255,255,0.15)" }}>
              {c}
            </span>
          ))}
        </div>
      </div>

      <div style={{ position: "absolute", top: 332, left: 20, ...kicker(10.5, { color: D.muted }), ...rise(t, base + 0.25) }}>
        Do something together
      </div>
      {ROOM_TILES.map((tile, i) => (
        <RoomTile key={tile.id} tile={tile} style={rise(t, base + 0.3 + i * 0.07, 18)} />
      ))}

      <div
        style={{
          position: "absolute",
          top: 640,
          left: 16,
          right: 16,
          display: "flex",
          alignItems: "center",
          gap: 12,
          padding: 14,
          borderRadius: 20,
          background: D.card,
          boxShadow: `inset 0 0 0 1px ${D.border}`,
          ...rise(t, base + 0.55),
        }}
      >
        <MessageCircle size={20} color={D.primary} />
        <div style={{ minWidth: 0 }}>
          <div style={sans(11.5, 400, { color: D.muted })}>Kavya</div>
          <div style={sans(14, 400, { color: D.fg })}>Okay, but where's the best coffee on campus?</div>
        </div>
      </div>
    </div>
  );
}

export function RoomTile({ tile, style }: { tile: (typeof ROOM_TILES)[number]; style?: CSSProperties }) {
  const Icon = tile.icon;
  return (
    <div
      style={{
        position: "absolute",
        left: tile.x,
        top: tile.y,
        width: TILE_W,
        height: TILE_H,
        borderRadius: 21,
        padding: 14,
        background: tile.bg,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.07)",
        ...style,
      }}
    >
      <Icon size={20} color="rgba(255,255,255,0.88)" />
      <div>
        <div style={sans(14, 600)}>{tile.title}</div>
        <div style={sans(11.5, 400, { color: "rgba(255,255,255,0.65)" })}>{tile.headline}</div>
      </div>
    </div>
  );
}

function RoomHeader({ title, icon: Icon }: { title: string; icon: LucideIcon }) {
  return (
    <div style={{ position: "absolute", top: 62, left: 20, right: 20, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <div style={{ width: 38, height: 38, borderRadius: "50%", background: "rgba(255,255,255,0.12)", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <X size={17} color="white" />
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 7, ...kicker(11, { color: "rgba(255,255,255,0.8)" }) }}>
          <Icon size={15} color="rgba(255,255,255,0.85)" /> {title}
        </div>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 7, padding: "5px 10px 5px 5px", borderRadius: 99, background: "rgba(255,255,255,0.1)" }}>
        <div style={{ position: "relative" }}>
          <Avatar src={KAVYA.photo} size={24} position={KAVYA.position} />
          <span style={{ position: "absolute", right: -1, bottom: -1, width: 9, height: 9, borderRadius: "50%", background: "hsl(150 60% 50%)", boxShadow: "0 0 0 2px hsl(300 30% 15%)" }} />
        </div>
        <span style={sans(11.5, 500, { color: "rgba(255,255,255,0.85)" })}>Kavya is here</span>
      </div>
    </div>
  );
}

/** 3 · 2 · 1: the shared ritual before every reveal. */
export function Countdown({ t, at, top = 330 }: { t: number; at: readonly [number, number, number]; top?: number }) {
  const numbers = ["3", "2", "1"];
  const active = at.findIndex((start, i) => t >= start && t < (at[i + 1] ?? start + 0.25));
  if (active < 0) return null;
  const start = at[active] ?? 0;
  const p = ramp(t, start, 0.22);
  const dim = clamp01(ramp(t, at[0] - 0.1, 0.12) - ramp(t, at[2] + 0.2, 0.1));
  return (
    <>
      <div style={{ position: "absolute", inset: 0, background: `rgba(10,6,16,${0.45 * dim})` }} />
      <div style={{ position: "absolute", left: 0, right: 0, top, display: "flex", justifyContent: "center" }}>
        <div style={{ position: "relative", width: 150, height: 150, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div
            style={{
              position: "absolute",
              inset: 0,
              borderRadius: "50%",
              boxShadow: `inset 0 0 0 2px hsl(350 78% 70% / ${0.8 * (1 - p)})`,
              transform: `scale(${mix(0.7, 1.35, p)})`,
            }}
          />
          <span
            style={{
              ...display(118, { color: "white", lineHeight: 1 }),
              transform: `scale(${mix(1.3, 1, p)})`,
              opacity: mix(0.2, 1, p),
              textShadow: "0 0 40px hsl(350 78% 63% / 0.6)",
            }}
          >
            {numbers[active]}
          </span>
        </div>
      </div>
    </>
  );
}

function ResultPill({ t, at, title, sub, top }: { t: number; at: number; title: string; sub?: string; top: number }) {
  const p = springAt(t, at, SPRING_SNAP);
  return (
    <div style={{ position: "absolute", left: 0, right: 0, top, textAlign: "center", opacity: clamp01(p * 1.4), transform: `translateY(${mix(12, 0, p)}px) scale(${mix(0.92, 1, p)})` }}>
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 8,
          padding: "10px 18px",
          borderRadius: 999,
          background: "rgba(255,255,255,0.14)",
          boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.16), 0 0 50px hsl(350 78% 63% / 0.35)",
          ...sans(17, 600),
        }}
      >
        <Sparkles size={17} color="hsl(40 95% 75%)" /> {title}
      </span>
      {sub && <div style={sans(13, 400, { color: "rgba(255,255,255,0.7)", marginTop: 9 })}>{sub}</div>}
    </div>
  );
}

function SongFace() {
  return (
    <div style={{ position: "absolute", inset: 0, borderRadius: 22, overflow: "hidden", background: "linear-gradient(155deg, #2A1838, #C94267)", backfaceVisibility: "hidden" }}>
      <div style={{ position: "absolute", left: 26, top: 22, width: 64, height: 64, borderRadius: "50%", background: "radial-gradient(circle at 35% 35%, #FBE3A8, #F2C46D 60%, #C98F3A)", boxShadow: "0 0 40px #F2C46D88" }} />
      <div style={{ position: "absolute", left: -20, right: -20, bottom: 70, height: 60, background: "linear-gradient(180deg, transparent, rgba(20,8,28,0.55))" }} />
      <div style={{ position: "absolute", left: 16, right: 16, bottom: 16 }}>
        <div style={display(21, { lineHeight: 1.05 })}>Midnight Drive</div>
        <div style={sans(12.5, 500, { color: "rgba(255,255,255,0.75)", marginTop: 4 })}>Lumen Park</div>
      </div>
    </div>
  );
}

function LockedFace({ locked }: { locked: number }) {
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        borderRadius: 22,
        background: "linear-gradient(160deg, rgba(255,255,255,0.12), rgba(255,255,255,0.04))",
        boxShadow: `inset 0 0 0 1px rgba(255,255,255,${mix(0.12, 0.3, locked)})`,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 10,
        backfaceVisibility: "hidden",
        transform: "rotateY(180deg)",
      }}
    >
      <div style={{ width: 48, height: 48, borderRadius: "50%", background: `hsl(350 78% 63% / ${0.18 + 0.2 * locked})`, display: "flex", alignItems: "center", justifyContent: "center", transform: `scale(${mix(0.8, 1, locked)})` }}>
        <Lock size={20} color="white" />
      </div>
      <div style={sans(13, 600, { color: `rgba(255,255,255,${mix(0.5, 0.95, locked)})` })}>{locked > 0.5 ? "Locked in" : "Choosing…"}</div>
    </div>
  );
}

/** Music Room: pick a song for each other, lock in, 3·2·1, reveal. */
export function MusicRoom({ t }: { t: number }) {
  const base = T.musicIn;
  const flip = ramp(t, T.musicReveal, 0.45);
  const cards = [
    { label: "Your pick for Kavya", lockAt: base + 0.22 },
    { label: "Kavya's pick for you", lockAt: base + 0.38 },
  ];
  return (
    <div style={{ ...screen, background: GRADIENT.roomMusic }}>
      <StatusBar />
      <RoomHeader title="Music Room" icon={Headphones} />
      <div style={{ position: "absolute", top: 136, left: 24, right: 24, ...rise(t, base + 0.12) }}>
        <div style={kicker(11, { color: "hsl(350 90% 80%)" })}>Song swap</div>
        <div style={display(31, { marginTop: 8, lineHeight: 1.08 })}>Pick a song for each other.</div>
      </div>
      <div style={{ position: "absolute", top: 262, left: 22, right: 22, display: "flex", gap: 14, perspective: 900 }}>
        {cards.map((card, i) => {
          const locked = ramp(t, card.lockAt, 0.25);
          const turn = mix(180, 0, ramp(t, T.musicReveal + i * 0.06, 0.45));
          return (
            <div key={card.label} style={{ flex: 1, ...rise(t, base + 0.2 + i * 0.08, 20) }}>
              <div style={sans(11.5, 500, { color: "rgba(255,255,255,0.7)", marginBottom: 8, textAlign: "center" })}>{card.label}</div>
              <div style={{ position: "relative", height: 224, transformStyle: "preserve-3d", transform: `rotateY(${turn}deg)` }}>
                <SongFace />
                <LockedFace locked={locked} />
              </div>
            </div>
          );
        })}
      </div>
      <Countdown t={t} at={[T.count3, T.count2, T.count1]} top={300} />
      <ResultPill t={t} at={T.musicReveal + 0.12} title="Same song." sub="Added to your queue." top={536} />
      {flip > 0 && flip < 1 && (
        <div style={{ position: "absolute", inset: 0, background: `radial-gradient(60% 40% at 50% 45%, hsl(350 78% 70% / ${0.35 * Math.sin(flip * Math.PI)}), transparent)` }} />
      )}
    </div>
  );
}

function Option({ label, icon: Icon, bg, top, children }: { label: string; icon: LucideIcon; bg: string; top: number; children?: ReactNode }) {
  return (
    <div
      style={{
        position: "absolute",
        left: 20,
        right: 20,
        top,
        height: 142,
        borderRadius: 26,
        background: bg,
        padding: "0 24px",
        display: "flex",
        alignItems: "center",
        gap: 16,
        boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.1), 0 20px 40px -24px rgba(0,0,0,0.7)",
        overflow: "hidden",
      }}
    >
      <Icon size={30} color="white" />
      <span style={display(34)}>{label}</span>
      <div style={{ marginLeft: "auto", display: "flex", gap: 8 }}>{children}</div>
    </div>
  );
}

/** Games Room — This or That: both choose, 3·2·1, reveal. */
export function GamesRoom({ t }: { t: number }) {
  const base = T.gamesIn;
  const mine = springAt(t, T.gamesChoose, SPRING_SNAP);
  const theirsHidden = springAt(t, T.gamesChoose + 0.12, SPRING_SNAP);
  const theirs = springAt(t, T.gamesReveal, SPRING_SNAP);
  const sunsetGlow = ramp(t, T.gamesReveal, 0.4);
  return (
    <div style={{ ...screen, background: GRADIENT.roomGames }}>
      <StatusBar />
      <RoomHeader title="Games Room" icon={Dices} />
      <div style={{ position: "absolute", top: 136, left: 24, right: 24, ...rise(t, base + 0.1) }}>
        <div style={kicker(11, { color: "hsl(40 90% 75%)" })}>This or That</div>
        <div style={display(34, { marginTop: 8 })}>Sunrise or sunset?</div>
      </div>
      <div style={rise(t, base + 0.18, 24)}>
        <Option label="Sunrise" icon={Sunrise} bg="linear-gradient(150deg, hsl(38 70% 58% / 0.55), hsl(20 60% 45% / 0.45))" top={250} />
      </div>
      <div style={rise(t, base + 0.25, 24)}>
        <Option
          label="Sunset"
          icon={Sunset}
          bg={`linear-gradient(150deg, hsl(350 70% ${mix(52, 60, sunsetGlow)}%), hsl(290 40% ${mix(30, 36, sunsetGlow)}%))`}
          top={412}
        >
          <div style={{ transform: `scale(${mine})`, opacity: clamp01(mine * 1.5) }}>
            <Avatar src={SHASHANK.photo} size={42} ring={2} position={SHASHANK.position} />
          </div>
          <div style={{ position: "relative", width: 42, height: 42, transform: `scale(${Math.max(theirsHidden, 0)})` }}>
            <div style={{ position: "absolute", inset: 0, opacity: 1 - theirs }}>
              <div style={{ width: 42, height: 42, borderRadius: "50%", background: "rgba(255,255,255,0.22)", boxShadow: "0 0 0 2px white", display: "flex", alignItems: "center", justifyContent: "center", ...sans(18, 700) }}>
                ?
              </div>
            </div>
            <div style={{ position: "absolute", inset: 0, opacity: theirs, transform: `scale(${mix(0.6, 1, theirs)})` }}>
              <Avatar src={KAVYA.photo} size={42} ring={2} position={KAVYA.position} />
            </div>
          </div>
        </Option>
      </div>
      <Countdown t={t} at={[T.gCount3, T.gCount2, T.gCount1]} top={300} />
      <ResultPill t={t} at={T.gamesReveal + 0.08} title="Same answer." top={590} />
    </div>
  );
}

/** Questions Room: one good question, answered separately. */
export function QuestionsRoom({ t }: { t: number }) {
  const base = T.questionsIn;
  return (
    <div style={{ ...screen, background: GRADIENT.roomQuestions }}>
      <StatusBar />
      <RoomHeader title="Questions Room" icon={MessageCircleQuestion} />
      <div
        style={{
          position: "absolute",
          top: 170,
          left: 20,
          right: 20,
          padding: "28px 24px",
          borderRadius: 28,
          background: "linear-gradient(160deg, rgba(255,255,255,0.14), rgba(255,255,255,0.05))",
          boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.14), 0 30px 60px -30px rgba(0,0,0,0.8)",
          ...rise(t, base + 0.05, 26),
        }}
      >
        <div style={kicker(11, { color: "hsl(350 90% 82%)" })}>Our questions</div>
        <div style={display(29, { marginTop: 14, lineHeight: 1.15 })}>What's one place on campus you'd show someone first?</div>
      </div>
      {[
        { who: "You", photo: SHASHANK.photo, pos: SHASHANK.position, at: base + 0.3 },
        { who: "Kavya", photo: KAVYA.photo, pos: KAVYA.position, at: base + 0.45 },
      ].map((row, i) => (
        <div
          key={row.who}
          style={{
            position: "absolute",
            top: 440 + i * 62,
            left: 20,
            right: 20,
            height: 52,
            borderRadius: 18,
            background: "rgba(255,255,255,0.08)",
            display: "flex",
            alignItems: "center",
            gap: 12,
            padding: "0 14px",
            ...rise(t, row.at, 12),
          }}
        >
          <Avatar src={row.photo} size={30} position={row.pos} />
          <span style={sans(14, 500, { flex: 1 })}>{row.who}</span>
          <span style={{ display: "flex", alignItems: "center", gap: 5, ...sans(12.5, 600, { color: "hsl(150 60% 70%)" }) }}>
            <Check size={15} color="hsl(150 60% 70%)" /> Answered
          </span>
        </div>
      ))}
    </div>
  );
}

export const HANGOUTS = ["Coffee & conversation", "Campus walk", "Food hunt", "Sunset & talk", "Study together", "Canteen chai"];

/** First Hangout: choose separately, see where you meet. */
export function HangoutRoom({ t }: { t: number }) {
  const base = T.hangoutIn;
  const both = springAt(t, base + 0.32, SPRING_SNAP);
  return (
    <div style={{ ...screen, background: GRADIENT.roomHangout }}>
      <StatusBar />
      <RoomHeader title="First Hangout" icon={CalendarHeart} />
      <div style={{ position: "absolute", top: 136, left: 24, right: 24, ...rise(t, base + 0.05) }}>
        <div style={kicker(11, { color: "hsl(32 90% 76%)" })}>Where you meet in the middle</div>
        <div style={display(31, { marginTop: 8 })}>Build your first hangout.</div>
      </div>
      <div style={{ position: "absolute", top: 262, left: 20, right: 20, display: "flex", flexWrap: "wrap", gap: 10 }}>
        {HANGOUTS.map((option, i) => {
          const chosen = i === 0;
          return (
            <div
              key={option}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                padding: chosen ? "12px 14px 12px 18px" : "12px 18px",
                borderRadius: 999,
                background: chosen ? `hsl(350 78% 63% / ${mix(0.2, 0.5, both)})` : "rgba(255,255,255,0.1)",
                boxShadow: chosen ? `inset 0 0 0 1.5px hsl(350 85% 75% / ${mix(0.3, 0.9, both)}), 0 0 ${40 * both}px hsl(350 78% 63% / 0.45)` : "none",
                ...sans(15, chosen ? 600 : 500, { color: chosen ? "white" : "rgba(255,255,255,0.72)" }),
                ...rise(t, base + 0.1 + i * 0.03, 10),
              }}
            >
              {option}
              {chosen && (
                <span style={{ display: "flex", transform: `scale(${both})` }}>
                  <Avatar src={SHASHANK.photo} size={24} ring={1.5} position={SHASHANK.position} />
                  <span style={{ marginLeft: -8 }}>
                    <Avatar src={KAVYA.photo} size={24} ring={1.5} position={KAVYA.position} />
                  </span>
                </span>
              )}
            </div>
          );
        })}
      </div>
      <ResultPill t={t} at={base + 0.4} title="You both picked this." top={470} />
    </div>
  );
}
