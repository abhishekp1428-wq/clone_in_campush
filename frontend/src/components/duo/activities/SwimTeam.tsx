import { useReducedMotion } from "framer-motion";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { GameShell } from "@/components/duo/games/GameShell";
import { ACTIVITIES } from "@/config/activities";
import {
  BASE_SPEED,
  INPUT_DELAY_TICKS,
  LANE_WIDTH,
  Lockstep,
  ROW_GAP,
  SWIMMER_RADIUS,
  TICKS_PER_SECOND,
  gapAt,
  rowAt,
  type Side,
  type Steer,
} from "@/lib/games/swim";
import { realtime } from "@/services";
import { cn } from "@/lib/utils";
import type { ActivityAnswer } from "@/types";
import { useLeave, useTalk } from "./gameHooks";
import { GameFinish, PILL, Problem, RunOpening } from "./gameParts";
import type { ActivityScreenProps } from "./types";
import { useRun } from "./useRun";

const KIND = "swim_team";
/** The simulation is stepped and drawn about 30 times a second, and not at all when hidden. */
const FRAME_MS = 33;
/** The other phone silent this long pauses the swim; this long ends it where you got to. */
const PAUSE_AFTER_MS = 5_000;
const END_AFTER_MS = 20_000;
/** Steering is sent at most 5 times a second; the current steer again every second as a keepalive. */
const SEND_EVERY_MS = 200;
const KEEPALIVE_MS = 1_000;
/** "Kavya is steering right" is read out at most this often. */
const SAY_EVERY_MS = 2_000;
/** While waiting for the other phone, "ready" is said again this often (the server forgets it after 30 s). */
const READY_AGAIN_MS = 20_000;

type Phase = "ready" | "waiting" | "countdown" | "swimming" | "paused" | "done";
type SwimResult = Extract<ActivityAnswer, { type: "swim_result" }>;

const metres = (mm: number) => `${Math.floor(mm / 1000)} m`;

/**
 * Swim Team (After dark, live only): one swimmer, two of you steering. Both
 * phones step the same simulation from the server's seed and start time, and
 * pass each steer to the other (lib/games/swim.ts keeps them in lockstep). The
 * distance and what's happening are words beside the pool, never in it.
 */
export function SwimTeam({ duo, partner, presence, live, onClose, onTalk, unseen }: ActivityScreenProps) {
  const info = ACTIVITIES[KIND];
  const reduce = useReducedMotion() === true;
  const { run, error, limit, answer, end, restart } = useRun(duo, KIND, { unseen });
  const talk = useTalk(duo.id, onTalk);
  const leave = useLeave(end, onClose);

  const [phase, setPhase] = useState<Phase>("ready");
  const [countdown, setCountdown] = useState(3);
  const [distance, setDistance] = useState(0);
  const [said, setSaid] = useState("");
  // The result, once the swim is over: sent, and kept to send again if that failed.
  const [unsent, setUnsent] = useState<SwimResult | null>(null);

  const runId = run?.id ?? null;
  const role: Side = run?.role ?? "left";
  const other: Side = role === "left" ? "right" : "left";

  const game = useRef<Lockstep | null>(null);
  const startsAt = useRef(0);
  const heard = useRef(0);
  const steer = useRef<Steer>(0);
  const sentAt = useRef(0);
  const sendTimer = useRef<number | undefined>(undefined);
  const lastSaid = useRef(0);
  const phaseRef = useRef<Phase>("ready");
  const finished = useRef(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  // The other phone's latest tick: a hit is called only once it has caught up to it,
  // since its late steer could still have swum round it.
  const theirTick = useRef(-1);
  // When the swim paused: the clock stands still until the other phone is back.
  const pausedAt = useRef<number | null>(null);

  const moveTo = useCallback((next: Phase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  // A rematch is a new run: everything of the last swim goes.
  useEffect(() => {
    game.current = null;
    finished.current = false;
    theirTick.current = -1;
    pausedAt.current = null;
    steer.current = 0;
    window.clearTimeout(sendTimer.current);
    setDistance(0);
    setSaid("");
    setUnsent(null);
    moveTo("ready");
  }, [runId, moveTo]);

  const tickNow = () =>
    Math.max(0, Math.floor((((pausedAt.current ?? Date.now()) - startsAt.current) * TICKS_PER_SECOND) / 1000));

  /** Back from a pause: the clock carries on from where it stood. */
  const resume = useCallback(() => {
    if (pausedAt.current !== null) {
      startsAt.current += Date.now() - pausedAt.current;
      pausedAt.current = null;
    }
    if (phaseRef.current === "paused") moveTo("swimming");
  }, [moveTo]);

  /** Sends the result; if it didn't get through, keeps it to send again (the same command). */
  const submit = useCallback(
    async (result: SwimResult) => {
      setUnsent(null);
      if ((await answer("result", result)) === null) setUnsent(result);
    },
    [answer],
  );

  const finish = useCallback(
    (dropped: boolean) => {
      if (finished.current || !game.current || !runId) return;
      finished.current = true;
      window.clearTimeout(sendTimer.current);
      moveTo("done");
      const state = game.current.state;
      void submit({ type: "swim_result", distance: state.distance, ticks: state.tick, dropped });
    },
    [submit, moveTo, runId],
  );

  const send = useCallback(() => {
    if (!game.current || !runId) return;
    const tick = tickNow() + INPUT_DELAY_TICKS;
    game.current.input(role, tick, steer.current);
    realtime.gameInput(duo.id, runId, tick, steer.current);
    sentAt.current = Date.now();
  }, [duo.id, role, runId]);

  /** A change of steer: sent now, or as soon as the 5-a-second budget allows. */
  const press = useCallback(
    (value: Steer) => {
      if (steer.current === value) return;
      steer.current = value;
      const phaseNow = phaseRef.current;
      if (phaseNow !== "swimming" && phaseNow !== "countdown" && phaseNow !== "paused") return;
      window.clearTimeout(sendTimer.current);
      const wait = SEND_EVERY_MS - (Date.now() - sentAt.current);
      if (wait <= 0) send();
      else sendTimer.current = window.setTimeout(send, wait);
    },
    [send],
  );

  // What the other phone and the server say about this swim.
  useEffect(() => {
    if (!runId) return;
    return realtime.on((event) => {
      if (!("duoId" in event) || event.duoId !== duo.id) return;
      const inSwim = phaseRef.current === "countdown" || phaseRef.current === "swimming" || phaseRef.current === "paused";
      // Back on the connection (a new socket knows nothing of this swim), or the server
      // has lost it: say ready again; the server answers with the swim's own start.
      const lostSeat = event.type === "error" && event.command.startsWith("game:") && event.code === "game_not_started";
      if ((event.type === "duo:joined" || lostSeat) && inSwim) {
        realtime.gameReady(duo.id, runId);
        return;
      }
      if (event.type === "game:start" && event.runId === runId) {
        if (game.current) return; // said again after a reconnect: already swimming
        // The server's start, on this phone's clock: the swim starts together.
        const at = Date.parse(event.startAt) - Date.parse(event.serverTime) + Date.now();
        if (Date.now() - at >= END_AFTER_MS) {
          // A swim that began long ago without this phone is over: swimming it now would
          // only send 0 m. Clear it, and be ready for a fresh one.
          realtime.gameLeave(duo.id, runId);
          realtime.gameReady(duo.id, runId);
          return;
        }
        game.current = new Lockstep(event.seed);
        startsAt.current = at;
        heard.current = startsAt.current;
        sentAt.current = startsAt.current;
        setCountdown(Math.max(1, Math.ceil((startsAt.current - Date.now()) / 1000)));
        moveTo("countdown");
      } else if (event.type === "game:input" && event.runId === runId) {
        game.current?.input(other, event.tick, event.steer);
        theirTick.current = Math.max(theirTick.current, event.tick);
        heard.current = Date.now();
        resume();
        if (event.steer === 1 && Date.now() - lastSaid.current >= SAY_EVERY_MS) {
          lastSaid.current = Date.now();
          setSaid(`${partner.name} is steering ${other}`);
        }
      } else if (event.type === "game:ended" && event.runId === runId) {
        finish(true);
      }
    });
  }, [duo.id, runId, other, partner.name, finish, moveTo, resume]);

  // Waiting for the other phone: say ready again now and then, so it's never forgotten.
  useEffect(() => {
    if (phase !== "waiting" || !runId) return;
    const timer = window.setInterval(() => realtime.gameReady(duo.id, runId), READY_AGAIN_MS);
    return () => window.clearInterval(timer);
  }, [phase, duo.id, runId]);

  // The clock: count down, step, pause on silence, keep alive, draw.
  useEffect(() => {
    if (phase !== "countdown" && phase !== "swimming" && phase !== "paused") return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      const current = game.current;
      if (!current) return;
      if (now < startsAt.current) {
        setCountdown(Math.max(1, Math.ceil((startsAt.current - now) / 1000)));
        return;
      }
      const silent = now - Math.max(heard.current, startsAt.current);
      if (silent >= END_AFTER_MS) return finish(true);
      // Still here, even while paused, so the other phone knows to carry on.
      if (now - sentAt.current >= KEEPALIVE_MS) send();
      if (silent >= PAUSE_AFTER_MS) {
        if (pausedAt.current === null) pausedAt.current = now;
        if (phaseRef.current !== "paused") moveTo("paused");
        return;
      }
      resume();
      if (phaseRef.current !== "swimming") moveTo("swimming");
      current.advanceTo(tickNow());
      setDistance(current.state.distance);
      // A hit counts once the other phone's steering has reached it.
      if (current.state.hit && theirTick.current >= current.state.tick) return finish(false);
      if (typeof document === "undefined" || !document.hidden) draw(canvas.current, current, reduce);
    }, FRAME_MS);
    return () => window.clearInterval(timer);
  }, [phase, finish, moveTo, send, reduce, resume]);

  // Leaving mid-swim ends it for the other phone too.
  useEffect(
    () => () => {
      window.clearTimeout(sendTimer.current);
      const now = phaseRef.current;
      if (runId && (now === "countdown" || now === "swimming" || now === "paused")) realtime.gameLeave(duo.id, runId);
    },
    [duo.id, runId],
  );

  const shell = (children: ReactNode, onEnd?: () => void) => (
    <GameShell title={info.title} kind={KIND} partner={partner} presence={presence} onClose={onClose} menu={onEnd ? { onEnd } : undefined}>
      {children}
    </GameShell>
  );

  if (!run) return shell(<RunOpening error={error} limit={limit} onRetry={restart} />);

  if (run.ended || run.status === "completed") {
    const together = `${metres(run.distance ?? 0)} together.`;
    return shell(
      <div className="flex flex-1 flex-col">
        <p className="sr-only" aria-live="polite">
          {run.ended ? "" : together}
        </p>
        <GameFinish
          finish={run.ended ? null : { heading: together, stubTitle: metres(run.distance ?? 0), stubLine: "Together" }}
          runId={run.id}
          at={run.completedAt ?? run.updatedAt}
          error={error}
          reduce={reduce}
          onAgain={restart}
          onTalk={() => talk(null)}
          onDone={onClose}
        />
      </div>,
    );
  }

  // This phone's result is in (sent just now, or before it left and came back): only the
  // other phone's is to come. Never Ready again: that swim is over for this phone.
  if (phase === "done" || run.submitted) {
    return shell(
      <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
        <Problem error={error} />
        <p className="font-semibold">{phase === "done" ? `${metres(distance)} together.` : "Your swim is in."}</p>
        <p className="mt-1 text-muted-foreground">{`Waiting for ${partner.name}'s phone to agree…`}</p>
        {unsent && (
          <button type="button" onClick={() => void submit(unsent)} className={cn(PILL, "mt-5 bg-primary text-ink tap")}>
            Send again
          </button>
        )}
      </div>,
      leave,
    );
  }

  const sides = `You steer ${role}, ${partner.name} steers ${other}. Both at once is a burst.`;

  if (phase === "ready" || phase === "waiting") {
    return shell(
      <div className="flex flex-1 flex-col px-5 pb-4">
        <Pool canvas={canvas} />
        <p className="mt-4 text-center text-muted-foreground">{sides}</p>
        <div className="mt-auto pt-4">
          <Problem error={error} />
          {phase === "waiting" ? (
            <p className="text-center font-semibold">{`Waiting for ${partner.name}…`}</p>
          ) : (
            <>
              {!live && <p className="mb-3 text-center text-muted-foreground">{`${partner.name} needs to be here too.`}</p>}
              <button
                type="button"
                disabled={!live}
                onClick={() => {
                  if (!runId) return;
                  realtime.gameReady(duo.id, runId);
                  moveTo("waiting");
                }}
                className={cn(PILL, "bg-primary text-ink tap disabled:opacity-45")}
              >
                Ready
              </button>
            </>
          )}
        </div>
      </div>,
      leave,
    );
  }

  const mine = role === "left";
  const held = (key: string) => key === " " || key === "Enter";
  const hold = {
    onPointerDown: () => press(1),
    onPointerUp: () => press(0),
    onPointerLeave: () => press(0),
    onPointerCancel: () => press(0),
    // Keyboard and switch access: held down while the key is.
    onKeyDown: (event: React.KeyboardEvent) => {
      if (!held(event.key)) return;
      event.preventDefault();
      if (!event.repeat) press(1);
    },
    onKeyUp: (event: React.KeyboardEvent) => {
      if (held(event.key)) press(0);
    },
  };
  return shell(
    <div className="flex flex-1 flex-col px-5 pb-4">
      <p className="sr-only" aria-live="polite">
        {said}
      </p>
      {phase === "countdown" ? (
        <p className="mt-10 text-center font-display text-[5rem] leading-none text-primary-ink" aria-live="assertive">
          {countdown}
        </p>
      ) : (
        <Pool canvas={canvas} />
      )}
      <div className="mx-[30px] mt-2.5 flex justify-between text-[0.84rem] text-muted-foreground">
        <span>Together</span>
        <b className="font-bold tabular-nums text-foreground">{metres(distance)}</b>
      </div>
      {phase === "paused" && (
        <p className="mt-3 text-center text-muted-foreground" aria-live="polite">
          <span className="font-semibold text-foreground">{`Waiting for ${partner.name}…`}</span>
          {" The swim carries on when their phone is back."}
        </p>
      )}
      <div className="mt-auto grid grid-cols-2 gap-2.5 pt-3.5 touch-none">
        {mine ? (
          <>
            <button type="button" {...hold} className="min-h-16 rounded-2xl bg-primary font-title text-ink">
              Left · you
            </button>
            <button type="button" disabled className="min-h-16 rounded-2xl font-title text-muted-foreground ring-[1.5px] ring-inset ring-border">
              {`Right · ${partner.name}`}
            </button>
          </>
        ) : (
          <>
            <button type="button" disabled className="min-h-16 rounded-2xl font-title text-muted-foreground ring-[1.5px] ring-inset ring-border">
              {`Left · ${partner.name}`}
            </button>
            <button type="button" {...hold} className="min-h-16 rounded-2xl bg-primary font-title text-ink">
              Right · you
            </button>
          </>
        )}
      </div>
    </div>,
    leave,
  );
}

function Pool({ canvas }: { canvas: React.RefObject<HTMLCanvasElement | null> }) {
  return (
    <div className="mx-auto mt-3 w-full max-w-[300px] overflow-hidden rounded-[10px] card-shadow" style={{ backgroundColor: "hsl(var(--mor) / 0.3)" }}>
      <canvas ref={canvas} aria-hidden className="block aspect-[300/380] w-full" />
    </div>
  );
}

/** The pool from just behind the swimmer to ten metres ahead: lane ropes, barriers, the swimmer. */
function draw(element: HTMLCanvasElement | null, game: Lockstep, reduce: boolean) {
  const g = element?.getContext("2d");
  if (!element || !g) return;
  const ratio = window.devicePixelRatio || 1;
  const width = element.clientWidth || 300;
  const height = (width * 380) / 300;
  if (element.width !== Math.round(width * ratio)) {
    element.width = Math.round(width * ratio);
    element.height = Math.round(height * ratio);
  }
  g.setTransform(ratio, 0, 0, ratio, 0, 0);
  const css = getComputedStyle(element);
  const ink = `hsl(${css.getPropertyValue("--ink").trim()})`;
  const rani = `hsl(${css.getPropertyValue("--primary").trim()})`;
  const paper = `hsl(${css.getPropertyValue("--paper").trim()})`;
  const { distance, x, seed } = game.state;
  const scale = width / LANE_WIDTH;
  const swimmerY = height - 70;
  const ahead = (mm: number) => swimmerY - (mm - distance) * scale;
  g.clearRect(0, 0, width, height);
  g.strokeStyle = ink;
  g.lineWidth = 2;
  g.setLineDash([3, 8]);
  // The lane ropes drift past (still, with reduced motion).
  g.lineDashOffset = reduce ? 0 : (distance * scale) % 11;
  for (const rope of [0.12, 0.88]) {
    g.beginPath();
    g.moveTo(width * rope, 0);
    g.lineTo(width * rope, height);
    g.stroke();
  }
  g.setLineDash([]);
  const first = Math.max(0, Math.floor((distance - 2000 - rowAt(0)) / ROW_GAP));
  for (let row = first; rowAt(row) < distance + (height / scale); row += 1) {
    const y = ahead(rowAt(row));
    const [left, right] = gapAt(seed, row);
    g.fillStyle = paper;
    g.strokeStyle = ink;
    g.lineWidth = 1.8;
    for (const [from, to] of [
      [0, left],
      [right, LANE_WIDTH],
    ] as const) {
      if (to - from < 1) continue;
      g.beginPath();
      g.roundRect(from * scale, y - 7, (to - from) * scale, 14, 7);
      g.fill();
      g.stroke();
    }
  }
  const sx = x * scale;
  const r = Math.max(6, SWIMMER_RADIUS * scale);
  g.strokeStyle = ink;
  g.lineWidth = 1.9;
  g.beginPath();
  g.moveTo(sx - 2 * r, swimmerY + 2 * r);
  g.quadraticCurveTo(sx, swimmerY + r + (BASE_SPEED % 7), sx + 2 * r, swimmerY + 2 * r);
  g.stroke();
  g.fillStyle = paper;
  g.beginPath();
  g.arc(sx, swimmerY, r, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.strokeStyle = rani;
  g.lineWidth = 2.4;
  g.beginPath();
  g.moveTo(sx - r, swimmerY + r * 0.5);
  g.lineTo(sx - 2 * r, swimmerY - r);
  g.stroke();
}
