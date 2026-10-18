import type { ReactNode } from "react";
import { AbsoluteFill } from "remotion";
import { clamp01, EASE_IN_OUT, EASE_OUT, mix, ramp } from "../lib/anim";
import { GRADIENT } from "../theme";
import { T } from "../timing";
import { Headline, words } from "../type/Headline";
import { DuoHome, GamesRoom, HangoutRoom, MusicRoom, QuestionsRoom, ROOM_TILES, TILE_H, TILE_W } from "../ui/Duo";
import { SCREEN_H, SCREEN_W } from "../ui/kit";
import { MatchScreen } from "../ui/Match";
import { MomentsScreen } from "../ui/Moments";

/** How large the phone's screen is while we are "inside" it. */
export const INSIDE_SCALE = 2.86;

/** Screen coordinates (390 × 844) → frame coordinates, at the inside scale. */
export const toFrame = (x: number, y: number, scale = INSIDE_SCALE) => ({
  x: 540 + (x - SCREEN_W / 2) * scale,
  y: 960 + (y - SCREEN_H / 2) * scale,
});

/** A screen filling the frame, with a slow living camera. */
function Screen({ children, t, scale = INSIDE_SCALE, opacity = 1, dx = 0, dy = 0, blur = 0, dim = 0 }: {
  children: ReactNode;
  t: number;
  scale?: number;
  opacity?: number;
  dx?: number;
  dy?: number;
  blur?: number;
  dim?: number;
}) {
  const sway = Math.sin(t * 0.5) * 0.8;
  return (
    <AbsoluteFill style={{ perspective: 2200, opacity }}>
      <div
        style={{
          position: "absolute",
          left: 540 - SCREEN_W / 2,
          top: 960 - SCREEN_H / 2,
          width: SCREEN_W,
          height: SCREEN_H,
          transform: `translate(${dx}px, ${dy}px) rotateX(${sway * 0.6}deg) rotateY(${sway}deg) scale(${scale})`,
          filter: blur || dim ? `blur(${blur}px) brightness(${1 - dim})` : undefined,
        }}
      >
        {children}
      </div>
    </AbsoluteFill>
  );
}

/** A circle of the new screen opening from one point of the old one. */
function Iris({ t, at, dur, x, y, children }: { t: number; at: number; dur: number; x: number; y: number; children: ReactNode }) {
  const p = ramp(t, at, dur, EASE_IN_OUT);
  if (p <= 0) return null;
  const r = mix(0, 2400, p);
  return <AbsoluteFill style={{ clipPath: `circle(${r}px at ${x}px ${y}px)` }}>{children}</AbsoluteFill>;
}

/** 12.2–23.7 s: inside the app — the match, the Duo, its rooms, its moments. */
export function SceneInside({ t }: { t: number }) {
  const push = ramp(t, T.matchIn, 3.2, EASE_OUT);
  // Match → Duo: the button grows into the Duo
  const button = toFrame(195, 575);
  // Duo home → Music Room: the tile opens into the room
  const tile = ROOM_TILES[0];
  const open = ramp(t, T.musicIn, 0.42, EASE_IN_OUT);
  const tileRect = tile
    ? {
        x: mix(tile.x, 0, open),
        y: mix(tile.y, 0, open),
        w: mix(TILE_W, SCREEN_W, open),
        h: mix(TILE_H, SCREEN_H, open),
        r: mix(21, 0, open),
      }
    : { x: 0, y: 0, w: SCREEN_W, h: SCREEN_H, r: 0 };

  const cross = (at: number, dur = 0.3) => ramp(t, at - dur / 2, dur, EASE_IN_OUT);
  const toGames = cross(T.gamesIn, 0.34);
  const toQuestions = cross(T.questionsIn, 0.3);
  const toHangout = cross(T.hangoutIn, 0.3);
  const toMoments = cross(T.momentsIn, 0.36);
  const headDim = ramp(t, T.momentsHead - 0.1, 0.4, EASE_IN_OUT) - ramp(t, T.pullBack - 0.3, 0.3, EASE_IN_OUT);
  // the camera tilts down the Duo home (names first, then the rooms), then
  // settles a little low so every room's header stays in frame
  const ROOM_DY = 70;
  const duoPan = mix(250, 40, ramp(t, T.duoIn + 0.15, 0.85, EASE_IN_OUT));
  const duoDy = mix(duoPan, ROOM_DY, open);

  return (
    <AbsoluteFill>
      {/* 04 — the match */}
      {t < T.duoIn + 0.3 && (
        <Iris t={t} at={T.matchIn - 0.04} dur={0.5} x={540} y={960}>
          <Screen t={t} scale={mix(INSIDE_SCALE + 0.25, INSIDE_SCALE + 0.12, push)}>
            <MatchScreen t={t} />
          </Screen>
        </Iris>
      )}
      <MatchFlash t={t} />
      {/* tap ripple on "Start your Duo" */}
      <Ripple t={t} at={T.tap} x={button.x} y={button.y} />

      {/* 05 — the Duo */}
      {t >= T.tap && t < T.gamesIn + 0.3 && (
        <Iris t={t} at={T.tap + 0.02} dur={0.5} x={button.x} y={button.y}>
          <Screen t={t} scale={INSIDE_SCALE} dy={duoDy}>
            <DuoHome t={t} />
            {/* the Music tile opening into the room */}
            {open > 0 && (
              <div
                style={{
                  position: "absolute",
                  left: tileRect.x,
                  top: tileRect.y,
                  width: tileRect.w,
                  height: tileRect.h,
                  borderRadius: tileRect.r,
                  overflow: "hidden",
                  background: GRADIENT.roomMusic,
                }}
              >
                <div style={{ opacity: ramp(t, T.musicIn + 0.2, 0.25), position: "absolute", left: 0, top: 0 }}>
                  <MusicRoom t={t} />
                </div>
              </div>
            )}
          </Screen>
        </Iris>
      )}
      {t >= T.gamesIn - 0.3 && t < T.questionsIn + 0.3 && (
        <Screen t={t} opacity={toGames * (1 - toQuestions)} dy={ROOM_DY + mix(60, 0, toGames) - toQuestions * 60}>
          <GamesRoom t={t} />
        </Screen>
      )}
      {t >= T.questionsIn - 0.3 && t < T.hangoutIn + 0.3 && (
        <Screen t={t} opacity={toQuestions * (1 - toHangout)} dy={ROOM_DY + mix(60, 0, toQuestions) - toHangout * 60}>
          <QuestionsRoom t={t} />
        </Screen>
      )}
      {t >= T.hangoutIn - 0.3 && t < T.momentsIn + 0.3 && (
        <Screen t={t} opacity={toHangout * (1 - toMoments)} dy={ROOM_DY + mix(60, 0, toHangout) - toMoments * 60}>
          <HangoutRoom t={t} />
        </Screen>
      )}
      {/* 06 — shared moments */}
      {t >= T.momentsIn - 0.3 && (
        <Screen t={t} opacity={toMoments} dy={90 + mix(40, 0, toMoments)} blur={headDim * 8} dim={headDim * 0.5}>
          <MomentsScreen t={t} />
        </Screen>
      )}
      <Headline
        t={t}
        start={T.momentsHead}
        end={T.pullBack - 0.04}
        lines={[words("Make little moments,", ["moments,"]), words("not just messages.")]}
        size={100}
      />
    </AbsoluteFill>
  );
}

/** The shared light becomes the match: a soft pulse of coral from the centre. */
function MatchFlash({ t }: { t: number }) {
  const up = ramp(t, T.matchIn - 0.06, 0.08);
  const down = ramp(t, T.matchIn + 0.02, 0.55, EASE_OUT);
  const a = clamp01(up - down);
  if (a <= 0) return null;
  return (
    <AbsoluteFill style={{ pointerEvents: "none", mixBlendMode: "screen" }}>
      <AbsoluteFill style={{ background: "radial-gradient(60% 40% at 50% 50%, hsl(350 90% 80%), hsl(350 78% 55% / 0.4) 45%, transparent 75%)", opacity: a }} />
      <div
        style={{
          position: "absolute",
          left: 540 - 500,
          top: 960 - 500,
          width: 1000,
          height: 1000,
          borderRadius: "50%",
          boxShadow: `inset 0 0 0 6px hsl(350 90% 85% / ${a})`,
          transform: `scale(${mix(0.1, 1.4, down)})`,
        }}
      />
    </AbsoluteFill>
  );
}

function Ripple({ t, at, x, y }: { t: number; at: number; x: number; y: number }) {
  const p = ramp(t, at, 0.5, EASE_OUT);
  if (p <= 0 || p >= 1) return null;
  return (
    <div
      style={{
        position: "absolute",
        left: x - 300,
        top: y - 300,
        width: 600,
        height: 600,
        borderRadius: "50%",
        boxShadow: `inset 0 0 0 ${mix(10, 2, p)}px rgba(255,255,255,${0.7 * (1 - p)})`,
        transform: `scale(${mix(0.2, 1.3, p)})`,
        opacity: clamp01(1 - p),
      }}
    />
  );
}
