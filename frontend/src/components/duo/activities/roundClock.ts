import { useEffect, useRef, useState } from "react";

/*
 * The clock of a round played on your own time (Quiz Battle, Word Battle), as
 * Name Place Animal Thing's is: due when this phone measured it as it sent the
 * open (the midpoint of that request plus the round's length), or the server's
 * `openedAt` plus the length after a reload. Read from the clock, never counted
 * in ticks, so a tab that was in the background is right the moment it's back.
 * At zero it hands the round in, once.
 */

export interface RoundSample {
  /** `<run id>:<round>`. */
  key: string;
  deadline: number;
}

export interface RoundClock {
  deadline: number | null;
  seconds: number;
  expired: boolean;
}

export function useRoundClock({
  round,
  openedAt,
  sample,
  totalMs,
  busy,
  onExpire,
}: {
  /** The round being played (`<run id>:<round>`); null when none is open. */
  round: string | null;
  openedAt: number | null;
  sample: RoundSample | null;
  totalMs: number;
  busy: boolean;
  /** Hands the round in; says whether it went (if not, it's tried again once `busy` clears). */
  onExpire: () => boolean;
}): RoundClock {
  const deadline =
    round === null ? null : sample?.key === round ? sample.deadline : openedAt === null ? null : openedAt + totalMs;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (deadline === null) return;
    const tick = () => setNow(Date.now());
    tick();
    const timer = window.setInterval(tick, 250);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [deadline]);
  const left = deadline === null ? totalMs : Math.min(Math.max(deadline - now, 0), totalMs);
  const expired = deadline !== null && left === 0;
  const handedIn = useRef<string | null>(null);
  const expire = useRef(onExpire);
  expire.current = onExpire;
  useEffect(() => {
    if (!expired || round === null || busy || handedIn.current === round) return;
    if (expire.current()) handedIn.current = round;
  }, [expired, round, busy]);
  return { deadline, seconds: Math.ceil(left / 1000), expired };
}
