import { describe, expect, it } from "vitest";
import { advanceRaftRace, createInitialRaftRace, RACE_LENGTH, scoreRaftRace } from "./logic";
describe("Campus Raft Rally physics", () => {
  it("starts at the river start with full fuel", () => { const race = createInitialRaftRace(); expect(race.distance).toBe(0); expect(race.fuel).toBe(100); });
  it("advances farther while both crew sides paddle", () => { const start = createInitialRaftRace(); const idle = advanceRaftRace(start, { port: false, starboard: false }, .1).state; const paddling = advanceRaftRace(start, { port: true, starboard: true }, .1).state; expect(paddling.distance).toBeGreaterThan(idle.distance); });
  it("never advances beyond the finish line", () => { const near = { ...createInitialRaftRace(), distance: RACE_LENGTH - 1, speed: 132 }; expect(advanceRaftRace(near, { port: true, starboard: true }, .1).state.distance).toBe(RACE_LENGTH); });
  it("keeps the score non-negative", () => { expect(scoreRaftRace({ ...createInitialRaftRace(), collisions: 99 })).toBe(0); });
});