/*
 * The clock of a Name Place Animal Thing sheet (Ruling 20): when it's due on
 * this phone, how long is left, what a screen reader hears about it, and the
 * hand-in at zero.
 */
import { useEffect, useRef, useState } from "react";
import { NAME_GAME_SECONDS } from "@/data/duoActivities";

/** The time to write a sheet, from the moment the letter shows. */
export const TIME_MS = NAME_GAME_SECONDS * 1000;

/** Milliseconds left before `deadline`, never below 0 or above the time a sheet gets. */
export function msLeft(deadline: number, now: number): number {
  return Math.min(Math.max(deadline - now, 0), TIME_MS);
}

/** Whole seconds left before `deadline`, rounded up; the full minute when there's none yet. */
export function secondsLeft(deadline: number | null, now: number): number {
  return deadline === null ? NAME_GAME_SECONDS : Math.ceil(msLeft(deadline, now) / 1000);
}

/** When a round is due by this phone's own clock, measured as it sent the open. */
export interface ClockSample {
  /** The round it was measured for: `<run id>:<round>`. */
  key: string;
  deadline: number;
}

/**
 * When the sheet being written is due, on this phone's clock. The measure this
 * phone took when it sent the open (the midpoint of that request plus a
 * minute) cancels any skew between the phone and the server, so it wins;
 * without one (a reload, an open sent elsewhere) it's the server's `openedAt`
 * plus a minute, less how far the server's clock is known to be `ahead`. While
 * this phone's open is still on its way there's no deadline yet: the round may
 * already be on screen from a live event, but its measure is the one to trust.
 */
export function dueAt({
  sheet,
  openedAt,
  sample,
  held,
  ahead = 0,
}: {
  /** The round being written (`<run id>:<round>`); null when none is open. */
  sheet: string | null;
  openedAt: number | null;
  sample: ClockSample | null;
  /** This round's open is still on its way. */
  held: boolean;
  /** How far ahead of this phone the server's clock is known to be, in ms. */
  ahead?: number;
}): number | null {
  if (sheet === null || held) return null;
  if (sample?.key === sheet) return sample.deadline;
  return openedAt === null ? null : openedAt + TIME_MS - ahead;
}

/**
 * How far ahead of this phone the server's clock must be, judged from a round
 * opened at `openedAt` and first seen at `now`: a round can't have opened
 * later than it's seen, so anything past now is the server running fast.
 */
export function serverAhead(openedAt: number, now: number): number {
  return Math.max(0, openedAt - now);
}

/**
 * Whole seconds left before `deadline`, always read from the clock (never
 * counted in ticks), so a tab that was in the background is right the moment
 * it's back. It looks four times a second, and again as the page comes back
 * into view; the screen redraws only when the second changes.
 */
export function useSecondsLeft(deadline: number | null): number {
  const [left, setLeft] = useState(() => ({ deadline, seconds: secondsLeft(deadline, Date.now()) }));
  useEffect(() => {
    if (deadline === null) return;
    const tick = () =>
      setLeft((was) => {
        const seconds = secondsLeft(deadline, Date.now());
        return was.deadline === deadline && was.seconds === seconds ? was : { deadline, seconds };
      });
    tick();
    const timer = window.setInterval(tick, 250);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [deadline]);
  // A new deadline is read straight from the clock until its first tick.
  return left.deadline === deadline ? left.seconds : secondsLeft(deadline, Date.now());
}

/** What a screen reader hears about the time: only these two marks, never every second. */
export type TimeMark = "30 seconds left." | "10 seconds left.";

export interface SheetClock {
  /** When the sheet is due on this phone's clock; null while held or with nothing open. */
  deadline: number | null;
  seconds: number;
  /** The time is up. */
  expired: boolean;
  /** The last mark the clock crossed while you watched, if any. */
  mark: TimeMark | null;
}

/**
 * The clock of the sheet being written. At zero it hands the sheet in, once
 * per round. `onExpire` says whether the sheet went: if something else was on
 * its way, it tries again as soon as that's done (`busy` clears). Marks are
 * said only for what the clock crosses after it's known: coming back at 25
 * seconds says nothing about 30.
 */
export function useSheetClock({
  sheet,
  openedAt,
  sample,
  held,
  busy,
  onExpire,
}: {
  sheet: string | null;
  openedAt: number | null;
  sample: ClockSample | null;
  held: boolean;
  /** A call is on its way. */
  busy: boolean;
  /** Hands the sheet in as it stands. False when it couldn't go yet. */
  onExpire: () => boolean;
}): SheetClock {
  // Without this phone's own measure (a reload), the server's clock running
  // ahead would hold the timer at a full minute for that long. It's judged
  // once, when the round is first seen here, and taken off.
  const [ahead, setAhead] = useState<{ sheet: string; ms: number } | null>(null);
  const judged = sheet !== null && openedAt !== null && !held && sample?.key !== sheet;
  if (judged && ahead?.sheet !== sheet) setAhead({ sheet, ms: serverAhead(openedAt, Date.now()) });
  const skew = ahead?.sheet === sheet ? ahead.ms : judged ? serverAhead(openedAt, Date.now()) : 0;
  const deadline = dueAt({ sheet, openedAt, sample, held, ahead: skew });
  const seconds = useSecondsLeft(deadline);
  const expired = deadline !== null && seconds === 0;

  // The seconds left when this round's deadline was first known.
  const [start, setStart] = useState<{ sheet: string; from: number } | null>(null);
  if (sheet !== null && deadline !== null && start?.sheet !== sheet) setStart({ sheet, from: seconds });
  const from = start?.sheet === sheet ? start.from : seconds;
  const mark: TimeMark | null =
    deadline === null ? null : seconds <= 10 && from > 10 ? "10 seconds left." : seconds <= 30 && from > 30 ? "30 seconds left." : null;

  const latest = useRef(onExpire);
  latest.current = onExpire;
  const handedIn = useRef<string | null>(null);
  useEffect(() => {
    if (!expired || sheet === null || handedIn.current === sheet) return;
    if (latest.current()) handedIn.current = sheet;
  }, [expired, sheet, busy]);

  return { deadline, seconds, expired, mark };
}
