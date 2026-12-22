export interface RaftRaceState {
  distance: number;
  lane: number;
  speed: number;
  fuel: number;
  boost: number;
  collisions: number;
  checkpoints: number;
  cleanPasses: number;
  syncSurges: number;
  passedHazards: number[];
  passedCheckpoints: number[];
}
export interface CrewInput { port: boolean; starboard: boolean }
export interface RaceEvent {
  type: 'collision' | 'checkpoint' | 'clean-pass';
  message: string;
}
export const RACE_LENGTH = 1_000;
export const RIVER_HAZARDS = [
  { id: 0, distance: 142, lane: -0.48, label: 'Floating log' },
  { id: 1, distance: 286, lane: 0.46, label: 'River rock' },
  { id: 2, distance: 432, lane: -0.12, label: 'Campus buoy' },
  { id: 3, distance: 584, lane: 0.58, label: 'Drifting crate' },
  { id: 4, distance: 735, lane: -0.55, label: 'River rock' },
  { id: 5, distance: 884, lane: 0.18, label: 'Floating log' },
] as const;
export const CHECKPOINTS = [250, 500, 750] as const;

export function createInitialRaftRace(): RaftRaceState {
  return {
    distance: 0, lane: 0, speed: 38, fuel: 100, boost: 0,
    collisions: 0, checkpoints: 0, cleanPasses: 0, syncSurges: 0,
    passedHazards: [], passedCheckpoints: [],
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function scoreRaftRace(state: RaftRaceState): number {
  return Math.max(0, Math.round(
    state.distance * 1.1 + state.checkpoints * 180 +
    state.cleanPasses * 60 + state.syncSurges * 90 - state.collisions * 120,
  ));
}

/** Frame-rate-independent raft physics. Opposing crew bursts turn the raft;
 * charging both sides together creates a straight-line thrust advantage. */
export function advanceRaftRace(
  state: RaftRaceState,
  input: CrewInput,
  deltaSeconds: number,
): { state: RaftRaceState; events: RaceEvent[] } {
  const dt = clamp(deltaSeconds, 0, 0.1);
  if (dt === 0 || state.distance >= RACE_LENGTH) return { state, events: [] };

  const portHeld = input.port && state.fuel > 0;
  const starboardHeld = input.starboard && state.fuel > 0;
  const crewCount = Number(portHeld) + Number(starboardHeld);
  const bothHeld = crewCount === 2;
  const steering = Number(starboardHeld) - Number(portHeld);
  const thrust = crewCount === 0 ? 0 : bothHeld ? 58 : 34;
  const drag = crewCount === 0 ? 9 : 3;
  const speed = clamp(state.speed + (thrust - drag + state.boost * 72) * dt, 26, 132);
  const lane = clamp(state.lane + steering * 0.82 * dt, -0.9, 0.9);
  const distance = Math.min(RACE_LENGTH, state.distance + speed * dt);
  const fuel = clamp(state.fuel + (crewCount === 0 ? 7 : -crewCount * 8) * dt, 0, 100);

  const passedHazards = [...state.passedHazards];
  const passedCheckpoints = [...state.passedCheckpoints];
  const events: RaceEvent[] = [];
  let collisions = state.collisions;
  let checkpoints = state.checkpoints;
  let cleanPasses = state.cleanPasses;
  let adjustedSpeed = speed;
  let adjustedFuel = fuel;

  for (const hazard of RIVER_HAZARDS) {
    if (!passedHazards.includes(hazard.id) && state.distance < hazard.distance && distance >= hazard.distance) {
      passedHazards.push(hazard.id);
      if (Math.abs(lane - hazard.lane) < 0.27) {
        collisions += 1;
        adjustedSpeed *= 0.62;
        adjustedFuel = Math.max(0, adjustedFuel - 16);
        events.push({ type: 'collision', message: 'Splash! ' + hazard.label + ' hit.' });
      } else {
        cleanPasses += 1;
        events.push({ type: 'clean-pass', message: 'Clean pass! +60 crew points.' });
      }
    }
  }

  for (const checkpoint of CHECKPOINTS) {
    if (!passedCheckpoints.includes(checkpoint) && state.distance < checkpoint && distance >= checkpoint) {
      passedCheckpoints.push(checkpoint);
      checkpoints += 1;
      events.push({ type: 'checkpoint', message: 'Checkpoint cleared! +180 points.' });
    }
  }

  return {
    state: {
      distance, lane, speed: adjustedSpeed, fuel: adjustedFuel,
      boost: Math.max(0, state.boost - dt * 1.35),
      collisions, checkpoints, cleanPasses, syncSurges: state.syncSurges,
      passedHazards, passedCheckpoints,
    },
    events,
  };
}
