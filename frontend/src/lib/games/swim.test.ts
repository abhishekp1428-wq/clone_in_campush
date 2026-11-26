import { describe, expect, it } from "vitest";
import {
  BASE_SPEED,
  INPUT_DELAY_TICKS,
  Lockstep,
  MAX_SPEED_PER_TICK,
  SNAPSHOT_TICKS,
  TICKS_PER_SECOND,
  initial,
  mulberry32,
  step,
  type Steer,
  type SwimState,
} from "./swim";

/** A steering script: [tick, side, steer] changes, as each phone would send them. */
type Change = readonly [number, "left" | "right", Steer];

function script(seed: number, length: number): Change[] {
  const next = mulberry32(seed);
  const changes: Change[] = [];
  const held = { left: 0 as Steer, right: 0 as Steer };
  for (let tick = 0; tick < length; tick += 1) {
    if (next() % 9 !== 0) continue;
    const side = next() % 2 === 0 ? "left" : "right";
    held[side] = held[side] === 1 ? 0 : 1;
    changes.push([tick, side, held[side]]);
  }
  return changes;
}

function runAll(seed: number, changes: readonly Change[], until: number): SwimState {
  const game = new Lockstep(seed);
  for (const [tick, side, steer] of changes) game.input(side, tick, steer);
  game.advanceTo(until);
  return game.state;
}

describe("Swim Team's simulation", () => {
  it("runs 30 ticks a second, steering 4 ticks ahead, keeping 90 ticks of snapshots", () => {
    expect(TICKS_PER_SECOND).toBe(30);
    expect(INPUT_DELAY_TICKS).toBe(4);
    expect(SNAPSHOT_TICKS).toBe(90);
  });

  it("is mulberry32, a 32-bit integer each call", () => {
    const next = mulberry32(42);
    const values = Array.from({ length: 5 }, () => next());
    expect(values.every((value) => Number.isInteger(value) && value >= 0 && value < 2 ** 32)).toBe(true);
    expect(mulberry32(42)()).toBe(values[0]);
  });

  it("keeps every number in the state a whole number", () => {
    let state = initial(7);
    for (let tick = 0; tick < 300; tick += 1) state = step(state, 1, tick % 3 === 0 ? 1 : 0);
    for (const value of Object.values(state)) {
      if (typeof value === "number") expect(Number.isInteger(value)).toBe(true);
    }
  });

  it("gives the same state for the same seed and inputs", () => {
    const changes = script(3, 1800);
    expect(runAll(11, changes, 1800)).toEqual(runAll(11, changes, 1800));
  });

  it("swims straight with nobody steering, sideways with one, and bursts with both", () => {
    const start = initial(5);
    expect(step(start, 0, 0)).toMatchObject({ x: start.x, distance: BASE_SPEED });
    expect(step(start, 1, 0).x).toBeLessThan(start.x);
    expect(step(start, 0, 1).x).toBeGreaterThan(start.x);
    expect(step(start, 1, 1)).toMatchObject({ x: start.x, distance: MAX_SPEED_PER_TICK });
  });

  it("rolling back and replaying equals never rolling back", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const changes = script(seed * 17, 900);
      const known = runAll(seed, changes, 900);
      // The other phone's changes arrive late, up to 80 ticks after they happened.
      const late = new Lockstep(seed);
      const mine = changes.filter(([, side]) => side === "left");
      const theirs = changes.filter(([, side]) => side === "right");
      for (const [tick, side, steer] of mine) late.input(side, tick, steer);
      let delivered = 0;
      for (let now = 0; now <= 900; now += 10) {
        late.advanceTo(now);
        while (delivered < theirs.length && theirs[delivered]![0] <= now - 80) {
          const [tick, side, steer] = theirs[delivered]!;
          late.input(side, tick, steer);
          delivered += 1;
        }
      }
      while (delivered < theirs.length) {
        const [tick, side, steer] = theirs[delivered]!;
        late.input(side, tick, steer);
        delivered += 1;
      }
      late.advanceTo(900);
      expect(late.state).toEqual(known);
    }
  });

  it("applies an input older than its snapshots at the oldest one it has", () => {
    const game = new Lockstep(9);
    game.advanceTo(300);
    game.input("right", 10, 1); // 290 ticks ago: far past the 90 kept
    game.advanceTo(301);
    expect(game.state.tick).toBe(301);
    expect(game.oldestSnapshot()).toBeGreaterThanOrEqual(301 - SNAPSHOT_TICKS);
  });

  it("changes nothing for a duplicate or out-of-order input", () => {
    const changes = script(21, 600);
    const once = runAll(4, changes, 600);
    const shuffled = [...changes, ...changes].reverse();
    expect(runAll(4, shuffled, 600)).toEqual(once);
  });

  it("never swims faster than the server accepts", () => {
    const state = runAll(6, script(8, 1800), 1800);
    expect(state.distance).toBeLessThanOrEqual(state.tick * MAX_SPEED_PER_TICK);
  });

  it("hits something within two minutes with nobody steering", () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      let state = initial(seed);
      while (!state.hit && state.tick < 2 * 60 * TICKS_PER_SECOND) state = step(state, 0, 0);
      expect(state.hit).toBe(true);
    }
  });

  it("stops once it's hit", () => {
    let state = initial(2);
    while (!state.hit) state = step(state, 0, 0);
    expect(step(state, 1, 1)).toEqual(state);
  });
});
