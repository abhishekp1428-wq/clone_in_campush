// A tiny in-browser synthesiser that plays the demo tracks (and movie scores).
// No audio files, nothing licensed: each track is a looping chord progression
// with a pad, soft plucks, bass and light drums, generated from TrackSynth.
// Notes are scheduled a quarter-second ahead on the Web Audio clock, so timing
// stays exact even when the main thread is busy.
import type { ScaleName, TrackSynth } from "@/types/music";

const SCALES: Readonly<Record<ScaleName, readonly number[]>> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  pentatonic: [0, 2, 4, 7, 9],
};

/** How far ahead notes are scheduled, and how often the scheduler wakes (s, ms). */
const LOOKAHEAD_S = 0.25;
const TICK_MS = 50;
/** Tracks fade in and out over this long (s). */
const FADE_S = 2.5;
const STEPS_PER_BAR = 8;

export interface PlayableTrack {
  id: string;
  durationMs: number;
  synth: TrackSynth;
}

export interface PlayerSnapshot {
  trackId: string | null;
  playing: boolean;
  volume: number;
  muted: boolean;
  playBlocked?: boolean;
}

let sharedContext: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;
let impulse: AudioBuffer | null = null;
/** Players currently making sound through `sharedContext`. */
let liveSessions = 0;

/** One AudioContext for the app, created on the first explicit play. */
function audioContext(): AudioContext | null {
  if (sharedContext) return sharedContext;
  if (typeof window === "undefined" || typeof window.AudioContext !== "function") return null;
  sharedContext = new window.AudioContext();
  return sharedContext;
}

function noise(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer) return noiseBuffer;
  const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  // Deterministic "noise": the same hiss every time.
  let seed = 7;
  for (let i = 0; i < data.length; i++) {
    seed = (seed * 16807) % 2147483647;
    data[i] = (seed / 2147483647) * 2 - 1;
  }
  noiseBuffer = buffer;
  return buffer;
}

/** A soft room: two seconds of decaying noise, used as a reverb impulse. */
function roomImpulse(ctx: AudioContext): AudioBuffer {
  if (impulse) return impulse;
  const length = Math.floor(ctx.sampleRate * 2.2);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    let seed = 11 + channel;
    for (let i = 0; i < length; i++) {
      seed = (seed * 16807) % 2147483647;
      const decay = Math.pow(1 - i / length, 3.2);
      data[i] = ((seed / 2147483647) * 2 - 1) * decay;
    }
  }
  impulse = buffer;
  return buffer;
}

const midiToHz = (note: number) => 440 * Math.pow(2, (note - 69) / 12);

/** A playing stretch of one track; replaced on every seek or resume. */
interface Session {
  track: PlayableTrack;
  out: GainNode;
  /** AudioContext time at which the track's `offsetS` played. */
  startTime: number;
  offsetS: number;
  step: number;
  nextStepTime: number;
}

export class SynthPlayer {
  private readonly level: number;
  private master: GainNode | null = null;
  private send: GainNode | null = null;
  private track: PlayableTrack | null = null;
  private offsetMs = 0;
  private session: Session | null = null;
  private timer: number | null = null;
  private volume = 0.8;
  private muted = false;
  private snapshot: PlayerSnapshot = { trackId: null, playing: false, volume: 0.8, muted: false };
  private readonly listeners = new Set<() => void>();
  private readonly endedListeners = new Set<(trackId: string) => void>();

  /** `level` scales everything this player makes (a movie score sits lower than music). */
  constructor(level = 1) {
    this.level = level;
  }

  getSnapshot = (): PlayerSnapshot => this.snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  onEnded(listener: (trackId: string) => void): () => void {
    this.endedListeners.add(listener);
    return () => this.endedListeners.delete(listener);
  }

  private publish(): void {
    this.snapshot = {
      trackId: this.track?.id ?? null,
      playing: this.session !== null,
      volume: this.volume,
      muted: this.muted,
    };
    for (const listener of this.listeners) listener();
  }

  /** Where playback is, in ms from the start of the track. */
  position(): number {
    const session = this.session;
    const ctx = sharedContext;
    if (!session || !ctx) return this.offsetMs;
    return Math.min(
      session.track.durationMs,
      (session.offsetS + Math.max(0, ctx.currentTime - session.startTime)) * 1000,
    );
  }

  /** Cues a track (paused). Playing only ever starts from `play()`. */
  load(track: PlayableTrack, positionMs = 0): void {
    const same = this.track?.id === track.id;
    if (same && Math.abs(this.position() - positionMs) < 500) return;
    this.endSession();
    this.track = track;
    this.offsetMs = Math.max(0, Math.min(positionMs, track.durationMs - 1000));
    this.publish();
  }

  /**
   * Builds the audio graph before anyone presses play. Opening an AudioContext
   * blocks the main thread while the device starts (a few hundred ms on a
   * phone), so rooms call this once they're idle and the tap stays instant.
   */
  prepare(): void {
    const ctx = audioContext();
    if (!ctx) return;
    this.ensureGraph(ctx);
    noise(ctx);
  }

  /** Lets the audio device go when this room is done and nothing is playing. */
  release(): void {
    if (liveSessions > 0 || !sharedContext) return;
    void sharedContext.suspend();
  }

  /** Starts or resumes. Browsers only allow sound after a tap, so call this from one. */
  async play(): Promise<void> {
    const track = this.track;
    const ctx = audioContext();
    if (!track || !ctx) return;
    if (ctx.state === "suspended") await ctx.resume();
    if (this.session) return;
    this.ensureGraph(ctx);
    this.startSession(ctx, track, this.offsetMs / 1000);
    this.publish();
  }

  pause(): void {
    if (!this.session) return;
    this.offsetMs = this.position();
    this.endSession();
    this.publish();
  }

  seek(positionMs: number): void {
    const track = this.track;
    if (!track) return;
    const target = Math.max(0, Math.min(positionMs, track.durationMs - 500));
    const ctx = sharedContext;
    if (this.session && ctx) {
      this.endSession();
      this.startSession(ctx, track, target / 1000);
    } else {
      this.offsetMs = target;
    }
    this.publish();
  }

  setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    this.applyLevel();
    this.publish();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyLevel();
    this.publish();
  }

  /** Stops and forgets the track position. */
  stop(): void {
    this.endSession();
    this.offsetMs = 0;
    this.publish();
  }

  private applyLevel(): void {
    const ctx = sharedContext;
    if (!this.master || !ctx) return;
    const target = this.muted ? 0 : this.volume * this.level;
    this.master.gain.setTargetAtTime(target, ctx.currentTime, 0.05);
  }

  private ensureGraph(ctx: AudioContext): void {
    if (this.master) return;
    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : this.volume * this.level;
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -18;
    compressor.ratio.value = 3;
    master.connect(compressor).connect(ctx.destination);
    const reverb = ctx.createConvolver();
    reverb.buffer = roomImpulse(ctx);
    const wet = ctx.createGain();
    wet.gain.value = 0.28;
    reverb.connect(wet).connect(master);
    const send = ctx.createGain();
    send.gain.value = 1;
    send.connect(reverb);
    this.master = master;
    this.send = send;
  }

  private startSession(ctx: AudioContext, track: PlayableTrack, offsetS: number): void {
    const master = this.master;
    if (!master) return;
    const out = ctx.createGain();
    const now = ctx.currentTime + 0.05;
    out.gain.setValueAtTime(0, now);
    out.gain.linearRampToValueAtTime(1, now + (offsetS < 0.5 ? FADE_S * 0.4 : 0.35));
    out.connect(master);
    if (this.send) out.connect(this.send);

    const stepS = 60 / track.synth.bpm / 2;
    const step = Math.ceil(offsetS / stepS);
    this.session = {
      track,
      out,
      startTime: now,
      offsetS,
      step,
      nextStepTime: now + (step * stepS - offsetS),
    };
    liveSessions += 1;
    this.timer = window.setInterval(() => this.tick(), TICK_MS);
    this.tick();
  }

  private endSession(): void {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
    const session = this.session;
    const ctx = sharedContext;
    this.session = null;
    if (!session) return;
    liveSessions = Math.max(0, liveSessions - 1);
    if (!ctx) return;
    // A short fade instead of a click, then let the graph go.
    const now = ctx.currentTime;
    session.out.gain.cancelScheduledValues(now);
    session.out.gain.setValueAtTime(session.out.gain.value, now);
    session.out.gain.linearRampToValueAtTime(0, now + 0.08);
    window.setTimeout(() => session.out.disconnect(), 400);
  }

  private tick(): void {
    const session = this.session;
    const ctx = sharedContext;
    if (!session || !ctx) return;
    const { track } = session;
    const endS = track.durationMs / 1000;
    const stepS = 60 / track.synth.bpm / 2;
    const horizon = ctx.currentTime + LOOKAHEAD_S;

    while (session.nextStepTime < horizon) {
      const trackTime = session.offsetS + (session.nextStepTime - session.startTime);
      if (trackTime >= endS) break;
      this.scheduleStep(ctx, session, session.step, session.nextStepTime, trackTime, endS);
      session.step += 1;
      session.nextStepTime += stepS;
    }

    if (this.position() >= track.durationMs - 30) {
      const ended = track.id;
      this.offsetMs = 0;
      this.endSession();
      this.publish();
      for (const listener of this.endedListeners) listener(ended);
    }
  }

  private scheduleStep(
    ctx: AudioContext,
    session: Session,
    step: number,
    time: number,
    trackTime: number,
    endS: number,
  ): void {
    const { synth } = session.track;
    const scale = SCALES[synth.scale];
    const bar = Math.floor(step / STEPS_PER_BAR);
    const inBar = step % STEPS_PER_BAR;
    const degree = synth.progression[bar % synth.progression.length] ?? 0;
    const tone = (index: number, octave = 0) => {
      const position = degree + index * 2;
      const interval = scale[position % scale.length] ?? 0;
      return synth.root + interval + 12 * (Math.floor(position / scale.length) + octave);
    };
    // Gentle fade in and out at the track's ends.
    const edge = Math.min(1, trackTime / FADE_S, (endS - trackTime) / FADE_S);
    const gain = Math.max(0, edge);
    const stepS = 60 / synth.bpm / 2;
    const swing = synth.drums === "lofi" && inBar % 2 === 1 ? stepS * 0.12 : 0;
    const at = time + swing;

    if (inBar === 0) this.pad(ctx, session.out, [tone(0), tone(1), tone(2)], at, stepS * STEPS_PER_BAR, synth.brightness, gain);
    const arp = synth.arpeggio[inBar] ?? -1;
    if (arp >= 0) this.pluck(ctx, session.out, midiToHz(tone(arp, 1)), at, gain);
    if (inBar === 0 || inBar === 4 || (synth.drums === "lofi" && inBar === 3)) {
      this.bass(ctx, session.out, midiToHz(tone(0, -1)), at, gain);
    }
    if (synth.drums !== "none") {
      if (inBar === 0 || inBar === 4) this.kick(ctx, session.out, at, gain);
      if (synth.drums === "lofi" && (inBar === 2 || inBar === 6)) this.snare(ctx, session.out, at, gain);
      if (inBar % 2 === 1 || synth.drums === "lofi") this.hat(ctx, session.out, at, gain * (inBar % 2 ? 1 : 0.6));
    }
  }

  private pad(
    ctx: AudioContext,
    out: AudioNode,
    notes: readonly number[],
    time: number,
    length: number,
    brightness: number,
    gain: number,
  ): void {
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 500 + brightness * 1500;
    filter.Q.value = 0.6;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, time);
    env.gain.linearRampToValueAtTime(0.05 * gain, time + 0.6);
    env.gain.setValueAtTime(0.05 * gain, time + length - 0.1);
    env.gain.linearRampToValueAtTime(0, time + length + 0.9);
    filter.connect(env).connect(out);
    for (const note of notes) {
      for (const [type, detune] of [["sawtooth", -7], ["triangle", 6]] as const) {
        const osc = ctx.createOscillator();
        osc.type = type;
        osc.frequency.value = midiToHz(note);
        osc.detune.value = detune;
        osc.connect(filter);
        osc.start(time);
        osc.stop(time + length + 1);
      }
    }
  }

  private pluck(ctx: AudioContext, out: AudioNode, hz: number, time: number, gain: number): void {
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.value = hz;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.exponentialRampToValueAtTime(0.085 * gain + 0.0001, time + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.42);
    osc.connect(env).connect(out);
    osc.start(time);
    osc.stop(time + 0.5);
  }

  private bass(ctx: AudioContext, out: AudioNode, hz: number, time: number, gain: number): void {
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.value = hz;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.exponentialRampToValueAtTime(0.16 * gain + 0.0001, time + 0.02);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.5);
    osc.connect(env).connect(out);
    osc.start(time);
    osc.stop(time + 0.6);
  }

  private kick(ctx: AudioContext, out: AudioNode, time: number, gain: number): void {
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(140, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.12);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.28 * gain + 0.0001, time);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.3);
    osc.connect(env).connect(out);
    osc.start(time);
    osc.stop(time + 0.32);
  }

  private snare(ctx: AudioContext, out: AudioNode, time: number, gain: number): void {
    const source = ctx.createBufferSource();
    source.buffer = noise(ctx);
    const band = ctx.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = 1800;
    band.Q.value = 0.8;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.07 * gain + 0.0001, time);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.15);
    source.connect(band).connect(env).connect(out);
    source.start(time, 0.1, 0.2);
  }

  private hat(ctx: AudioContext, out: AudioNode, time: number, gain: number): void {
    const source = ctx.createBufferSource();
    source.buffer = noise(ctx);
    const high = ctx.createBiquadFilter();
    high.type = "highpass";
    high.frequency.value = 7000;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.028 * gain + 0.0001, time);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.045);
    source.connect(high).connect(env).connect(out);
    source.start(time, 0.3, 0.06);
  }
}
