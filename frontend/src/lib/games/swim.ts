// Swim Team's simulation: what both phones compute, tick by tick, from the same
// seed and the same steering, so they show the same swim (spec, "Swim Team").
//
// Everything is whole numbers (millimetres and ticks) and the only randomness is
// mulberry32 from the server's seed, so the two phones can't drift apart on
// floating point. Steering arrives late from the other phone; `Lockstep` keeps
// snapshots of the last SNAPSHOT_TICKS and replays from the tick it changed.

export const TICKS_PER_SECOND = 30;
/** Each phone's steer is scheduled this many ticks ahead (about 133 ms). */
export const INPUT_DELAY_TICKS = 4;
/** How far back a late steer can still be replayed exactly. */
export const SNAPSHOT_TICKS = 90;

/** Swimming on, per tick, in millimetres. */
export const BASE_SPEED = 50;
/** Both steering at once: a burst. The server refuses anything faster (rules/swim.py). */
export const MAX_SPEED_PER_TICK = 100;
/** Sideways per tick while one of you steers. */
export const SIDE_SPEED = 60;

/** The lane, and the swimmer in it. */
export const LANE_WIDTH = 6000;
export const SWIMMER_RADIUS = 250;

/** The barriers across the lane: the first, how far apart, and the gap through each. */
export const FIRST_ROW = 8000;
export const ROW_GAP = 4000;
const GAP_START = 2400;
const GAP_MIN = 1400;
const GAP_SHRINK = 40;

export type Steer = 0 | 1;
export type Side = "left" | "right";

export interface SwimState {
  seed: number;
  tick: number;
  /** Across the lane, from its left edge (mm). */
  x: number;
  /** Down the lane (mm): how far the two of you have swum. */
  distance: number;
  hit: boolean;
}

/** mulberry32: a small, fast PRNG, the same on every engine. Each call is a uint32. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  };
}

/** Where row `row`'s barrier is down the lane. */
export function rowAt(row: number): number {
  return FIRST_ROW + row * ROW_GAP;
}

/** The gap through row `row`'s barrier, as [left, right] across the lane (mm). */
export function gapAt(seed: number, row: number): readonly [number, number] {
  const width = Math.max(GAP_MIN, GAP_START - row * GAP_SHRINK);
  const room = LANE_WIDTH - width;
  const left = mulberry32((seed ^ Math.imul(row + 1, 0x9e3779b1)) >>> 0)() % (room + 1);
  return [left, left + width];
}

export function initial(seed: number): SwimState {
  return { seed: seed >>> 0, tick: 0, x: LANE_WIDTH / 2, distance: 0, hit: false };
}

/** One tick: the left player's steer and the right player's. A swim that's hit stays put. */
export function step(state: SwimState, left: Steer, right: Steer): SwimState {
  if (state.hit) return state;
  const burst = left === 1 && right === 1;
  const sideways = burst ? 0 : left === 1 ? -SIDE_SPEED : right === 1 ? SIDE_SPEED : 0;
  const x = Math.min(LANE_WIDTH - SWIMMER_RADIUS, Math.max(SWIMMER_RADIUS, state.x + sideways));
  const distance = state.distance + (burst ? MAX_SPEED_PER_TICK : BASE_SPEED);
  let hit = false;
  // Every barrier crossed this tick (at most one at these speeds, but say so plainly).
  let row = state.distance < FIRST_ROW ? 0 : Math.floor((state.distance - FIRST_ROW) / ROW_GAP) + 1;
  for (; rowAt(row) <= distance; row += 1) {
    const [gapLeft, gapRight] = gapAt(state.seed, row);
    if (x - SWIMMER_RADIUS < gapLeft || x + SWIMMER_RADIUS > gapRight) {
      hit = true;
      break;
    }
  }
  return { seed: state.seed, tick: state.tick + 1, x, distance, hit };
}

/**
 * The swim as both phones run it: steering by tick from each side (yours as you
 * press, theirs as it arrives), with snapshots to roll back to when theirs comes
 * in for a tick already simulated.
 */
export class Lockstep {
  private current: SwimState;
  private readonly snapshots = new Map<number, SwimState>();
  private readonly changes: Record<Side, Map<number, Steer>> = { left: new Map(), right: new Map() };

  constructor(seed: number) {
    this.current = initial(seed);
  }

  get state(): SwimState {
    return this.current;
  }

  /** The earliest tick a late steer can still be replayed from. */
  oldestSnapshot(): number {
    let oldest = this.current.tick;
    for (const tick of this.snapshots.keys()) oldest = Math.min(oldest, tick);
    return oldest;
  }

  /**
   * A side's steer from `tick` on. Repeating one is harmless; one for a tick already
   * simulated rolls back and replays (from the oldest snapshot, if it's older still).
   */
  input(side: Side, tick: number, steer: Steer): void {
    const at = Math.max(0, Math.floor(tick));
    if (this.changes[side].get(at) === steer) return;
    this.changes[side].set(at, steer);
    if (at >= this.current.tick) return;
    const target = Math.max(at, this.oldestSnapshot());
    const restored = this.snapshots.get(target);
    if (!restored) return;
    const until = this.current.tick;
    // Everything after `target` belonged to the timeline this steer just changed: a
    // replay that now ends earlier (a hit) must never leave those to roll back to.
    for (const kept of this.snapshots.keys()) if (kept > target) this.snapshots.delete(kept);
    this.current = restored;
    this.advanceTo(until);
  }

  /** Simulates up to (not including) tick `tick`'s step, keeping the last snapshots. */
  advanceTo(tick: number): void {
    while (this.current.tick < tick && !this.current.hit) {
      this.snapshots.set(this.current.tick, this.current);
      this.current = step(this.current, this.steerAt("left", this.current.tick), this.steerAt("right", this.current.tick));
    }
    if (this.current.hit && this.current.tick < tick) this.current = { ...this.current, tick };
    const keepFrom = this.current.tick - SNAPSHOT_TICKS;
    for (const kept of this.snapshots.keys()) if (kept < keepFrom) this.snapshots.delete(kept);
  }

  /** A side's steer at `tick`: its latest change at or before it; nobody pressing at first. */
  private steerAt(side: Side, tick: number): Steer {
    let best = -1;
    let steer: Steer = 0;
    for (const [at, value] of this.changes[side]) {
      if (at <= tick && at > best) {
        best = at;
        steer = value;
      }
    }
    return steer;
  }
}
