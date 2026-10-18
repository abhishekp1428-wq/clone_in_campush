// The film's original score and sound design, synthesised sample by sample so
// every hit lands on the picture. Reads the same beat map as the film
// (src/timing.ts) and writes public/audio/score.wav (48 kHz, 24-bit stereo).
//
//   node scripts/score.mjs
//
// Structure: an atmospheric intro (campus, notification, title pulse); a
// rhythmic electronic pulse that builds through Discover and Shared context; a
// deep impact on the match; a smooth groove for the Duo; a softer, warmer bed
// for Shared moments; an emotional lift back to campus; silence; one final hit.
import { writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { T, DURATION_S } from "../src/timing.ts";

const SR = 48000;
const N = Math.ceil(DURATION_S * SR);
const TAU = Math.PI * 2;

// ---------------------------------------------------------------- utilities
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(7);
const noise = () => rand() * 2 - 1;
const mtof = (m) => 440 * 2 ** ((m - 69) / 12);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (x) => x * x * (3 - 2 * x);

function bus() {
  return { L: new Float32Array(N), R: new Float32Array(N) };
}
const buses = {
  pad: bus(),
  bass: bus(),
  drums: bus(),
  hats: bus(),
  arp: bus(),
  fx: bus(),
  hits: bus(),
  bells: bus(),
};
const reverbSend = bus();
const delaySend = bus();

/** Adds a mono signal into a bus with equal-power panning and optional sends. */
function write(b, i, v, pan = 0, rev = 0, dly = 0) {
  if (i < 0 || i >= N) return;
  const a = (pan + 1) * 0.25 * Math.PI;
  const l = v * Math.cos(a) * Math.SQRT2;
  const r = v * Math.sin(a) * Math.SQRT2;
  b.L[i] += l;
  b.R[i] += r;
  if (rev) {
    reverbSend.L[i] += l * rev;
    reverbSend.R[i] += r * rev;
  }
  if (dly) {
    delaySend.L[i] += l * dly;
    delaySend.R[i] += r * dly;
  }
}

/** RBJ biquad, coefficients updatable per block. */
class Biquad {
  constructor(type, freq, q = 0.707) {
    this.type = type;
    this.x1 = this.x2 = this.y1 = this.y2 = 0;
    this.set(freq, q);
  }
  set(freq, q = this.q ?? 0.707) {
    this.q = q;
    const w = (TAU * clamp(freq, 10, SR * 0.45)) / SR;
    const cos = Math.cos(w);
    const alpha = Math.sin(w) / (2 * q);
    let b0, b1, b2;
    const a0 = 1 + alpha;
    if (this.type === "lp") {
      b0 = (1 - cos) / 2; b1 = 1 - cos; b2 = (1 - cos) / 2;
    } else if (this.type === "hp") {
      b0 = (1 + cos) / 2; b1 = -(1 + cos); b2 = (1 + cos) / 2;
    } else {
      b0 = alpha; b1 = 0; b2 = -alpha; // band-pass (0 dB peak)
    }
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0;
    this.a1 = (-2 * cos) / a0; this.a2 = (1 - alpha) / a0;
  }
  run(x) {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y;
    return y;
  }
}

/** Band-limited saw (polyBLEP). */
function sawStep(phase, inc) {
  let v = 2 * phase - 1;
  if (phase < inc) { const t = phase / inc; v -= t + t - t * t - 1; }
  else if (phase > 1 - inc) { const t = (phase - 1) / inc; v -= t * t + t + t + 1; }
  return v;
}

const S = (t) => Math.round(t * SR);

// ------------------------------------------------------------- instruments
/** A warm pad chord: three detuned saws per note, slow filter, wide. */
function pad(notes, start, end, { gain = 0.05, attack = 0.8, release = 1.4, cutoff = 1600, cutoffEnd = cutoff, air = 0.2, rev = 0.45, pan = 0.55 } = {}) {
  const from = S(start);
  const to = Math.min(N, S(end + release));
  notes.forEach((note, ni) => {
    [-7, 0, 7].forEach((cents, vi) => {
      const f = mtof(note) * 2 ** (cents / 1200);
      let phase = rand();
      const inc = f / SR;
      const lp = new Biquad("lp", cutoff, 0.6);
      const p = ((vi - 1) * pan + (ni % 2 ? 0.12 : -0.12));
      for (let i = from; i < to; i++) {
        const t = (i - from) / SR;
        const dur = end - start;
        if ((i - from) % 64 === 0) lp.set(cutoff + (cutoffEnd - cutoff) * smooth(clamp(t / Math.max(0.01, dur), 0, 1)));
        const env = t < attack ? smooth(t / attack) : t < dur ? 1 : Math.max(0, 1 - (t - dur) / release) ** 2;
        phase += inc; if (phase >= 1) phase -= 1;
        const v = lp.run(sawStep(phase, inc)) * env * gain / 3;
        write(buses.pad, i, v, clamp(p, -1, 1), rev);
      }
    });
    // a sine an octave below the lowest note adds body
    if (ni === 0) {
      const f = mtof(note - 12);
      for (let i = from; i < to; i++) {
        const t = (i - from) / SR;
        const dur = end - start;
        const env = t < attack ? smooth(t / attack) : t < dur ? 1 : Math.max(0, 1 - (t - dur) / release) ** 2;
        write(buses.pad, i, Math.sin(TAU * f * t) * env * gain * 0.6, 0, rev * 0.3);
      }
    }
  });
  // breath of air on top
  if (air > 0) {
    const bp = new Biquad("bp", 5200, 0.7);
    for (let i = from; i < to; i++) {
      const t = (i - from) / SR;
      const dur = end - start;
      const env = t < attack ? smooth(t / attack) : t < dur ? 1 : Math.max(0, 1 - (t - dur) / release) ** 2;
      write(buses.pad, i, bp.run(noise()) * env * gain * air, Math.sin(t * 0.7) * 0.6, rev);
    }
  }
}

function kick(t, gain = 0.8) {
  const from = S(t);
  let phase = 0;
  for (let k = 0; k < S(0.5); k++) {
    const x = k / SR;
    const f = 44 + 90 * Math.exp(-x * 38);
    phase += f / SR;
    const env = Math.exp(-x * 7.5);
    const click = k < 120 ? noise() * (1 - k / 120) * 0.25 : 0;
    write(buses.drums, from + k, (Math.sin(TAU * phase) * env + click) * gain);
  }
}

function clap(t, gain = 0.3) {
  const from = S(t);
  const bp = new Biquad("bp", 1500, 0.9);
  const hp = new Biquad("hp", 600);
  for (let k = 0; k < S(0.35); k++) {
    const x = k / SR;
    const bursts = x < 0.03 ? (Math.floor(x / 0.01) % 2 === 0 ? 1 : 0.4) : 1;
    const env = Math.exp(-x * 16) * bursts;
    const body = Math.sin(TAU * 185 * x) * Math.exp(-x * 40) * 0.4;
    write(buses.drums, from + k, (hp.run(bp.run(noise())) * 2.2 + body) * env * gain, 0.05, 0.35);
  }
}

function hat(t, gain = 0.07, open = false, pan = 0.25) {
  const from = S(t);
  const hp = new Biquad("hp", 7500, 0.8);
  const len = open ? 0.32 : 0.06;
  for (let k = 0; k < S(len); k++) {
    const x = k / SR;
    const env = Math.exp(-x * (open ? 9 : 70));
    write(buses.hats, from + k, hp.run(noise()) * env * gain, pan, 0.12);
  }
}

function shaker(t, gain = 0.035, pan = -0.3) {
  const from = S(t);
  const bp = new Biquad("bp", 6200, 1.2);
  for (let k = 0; k < S(0.08); k++) {
    const x = k / SR;
    const env = x < 0.012 ? x / 0.012 : Math.exp(-(x - 0.012) * 55);
    write(buses.hats, from + k, bp.run(noise()) * env * gain * 2, pan, 0.1);
  }
}

/** Sub bass note: sine + a little filtered saw, gently shaped. */
function bassNote(note, t, dur, gain = 0.3) {
  const from = S(t);
  const f = mtof(note);
  const lp = new Biquad("lp", 380, 0.9);
  let phase = rand();
  for (let k = 0; k < S(dur + 0.08); k++) {
    const x = k / SR;
    const env = (x < 0.008 ? x / 0.008 : 1) * (x < dur ? Math.exp(-x * 1.2) : Math.exp(-dur * 1.2) * Math.max(0, 1 - (x - dur) / 0.08));
    phase += f / SR; if (phase >= 1) phase -= 1;
    const v = Math.sin(TAU * phase) * 0.8 + lp.run(sawStep(phase, f / SR)) * 0.35;
    write(buses.bass, from + k, v * env * gain);
  }
}

/** A plucked synth note with a quick filter snap, sent to the delay. */
function pluck(note, t, { gain = 0.08, bright = 0.5, pan = 0, decay = 7, dly = 0.35, rev = 0.25 } = {}) {
  const from = S(t);
  const f = mtof(note);
  const lp = new Biquad("lp", 800, 1.1);
  let p1 = rand();
  let p2 = rand();
  for (let k = 0; k < S(0.6); k++) {
    const x = k / SR;
    if (k % 32 === 0) lp.set(500 + (3200 * bright + 600) * Math.exp(-x * 14));
    const env = (x < 0.003 ? x / 0.003 : 1) * Math.exp(-x * decay);
    p1 += f / SR; if (p1 >= 1) p1 -= 1;
    p2 += (f * 1.004) / SR; if (p2 >= 1) p2 -= 1;
    const v = lp.run(sawStep(p1, f / SR) * 0.6 + (p2 < 0.5 ? 0.4 : -0.4));
    write(buses.arp, from + k, v * env * gain, pan, rev, dly);
  }
}

/** FM bell: a clear, glassy tone for chimes and reveals. */
function bell(note, t, { gain = 0.1, pan = 0, decay = 2.2, ratio = 3.5, index = 2.4, rev = 0.5 } = {}) {
  const from = S(t);
  const f = mtof(note);
  for (let k = 0; k < S(Math.min(3, 5 / decay + 0.3)); k++) {
    const x = k / SR;
    const env = (x < 0.002 ? x / 0.002 : 1) * Math.exp(-x * decay);
    const mod = Math.sin(TAU * f * ratio * x) * index * Math.exp(-x * decay * 2.5);
    const v = Math.sin(TAU * f * x + mod) * 0.8 + Math.sin(TAU * f * 2 * x) * 0.08 * Math.exp(-x * decay * 3);
    write(buses.bells, from + k, v * env * gain, pan, rev);
  }
}

/** Deep cinematic impact: sub drop, body, and a burst of filtered air. */
function impact(t, gain = 0.9, { sub = 58, tail = 2.2 } = {}) {
  const from = S(t);
  let phase = 0;
  const lp = new Biquad("lp", 1800, 0.7);
  for (let k = 0; k < S(tail + 0.3); k++) {
    const x = k / SR;
    const f = sub * (0.55 + 0.45 * Math.exp(-x * 3)) + 60 * Math.exp(-x * 25);
    phase += f / SR;
    const env = Math.exp(-x * (1.9 / tail) * 1.6);
    const boom = Math.sin(TAU * phase) * env;
    const airEnv = Math.exp(-x * 5);
    if (k % 64 === 0) lp.set(300 + 3000 * Math.exp(-x * 6));
    const burst = lp.run(noise()) * airEnv * 0.5;
    const v = Math.tanh((boom * 1.4 + burst) * 1.2);
    write(buses.hits, from + k, v * gain, 0, 0.35);
  }
}

/** A swell that grows into a hit at `end` (reversed-cymbal feel). */
function swell(start, end, gain = 0.25, { from = 400, to = 7000 } = {}) {
  const a = S(start);
  const b = S(end);
  const bp = new Biquad("bp", from, 0.8);
  let phase = 0;
  for (let i = a; i < b; i++) {
    const x = (i - a) / (b - a);
    if ((i - a) % 64 === 0) bp.set(from * (to / from) ** x, 0.8 + x);
    const env = x ** 2.2;
    phase += (220 + 660 * x * x) / SR;
    const v = bp.run(noise()) * 1.6 + Math.sin(TAU * phase) * 0.12 * x;
    write(buses.fx, i, v * env * gain, Math.sin(x * 6) * 0.3, 0.3);
  }
}

/** Air moving past: a band of noise sweeping pitch and pan. */
function whoosh(t, dur = 0.4, gain = 0.12, { up = true, pan = [-0.6, 0.6] } = {}) {
  const a = S(t);
  const bp = new Biquad("bp", 500, 1.2);
  for (let k = 0; k < S(dur); k++) {
    const x = k / S(dur);
    if (k % 64 === 0) bp.set(up ? 350 * 12 ** x : 4000 * (1 / 10) ** x, 1.4);
    const env = Math.sin(Math.PI * x) ** 1.5;
    write(buses.fx, a + k, bp.run(noise()) * env * gain * 2.2, pan[0] + (pan[1] - pan[0]) * x, 0.25);
  }
}

/** A tiny tactile UI tick. */
function tick(t, freq = 2200, gain = 0.06, pan = 0) {
  const a = S(t);
  for (let k = 0; k < S(0.05); k++) {
    const x = k / SR;
    const env = Math.exp(-x * 110);
    write(buses.fx, a + k, (Math.sin(TAU * freq * x) * 0.7 + noise() * 0.3) * env * gain, pan, 0.15);
  }
}

/** A soft magnetic snap: click + short downward glide. */
function snap(t, gain = 0.09, pan = 0) {
  const a = S(t);
  let phase = 0;
  for (let k = 0; k < S(0.12); k++) {
    const x = k / SR;
    const f = 1100 * Math.exp(-x * 14) + 380;
    phase += f / SR;
    const env = Math.exp(-x * 34);
    const click = k < 60 ? noise() * (1 - k / 60) * 0.5 : 0;
    write(buses.fx, a + k, (Math.sin(TAU * phase) + click) * env * gain, pan, 0.3);
  }
}

/** The screen waking: a glassy upward glide. */
function wakeTone(t, gain = 0.07) {
  const a = S(t);
  let p1 = 0;
  let p2 = 0;
  for (let k = 0; k < S(0.7); k++) {
    const x = k / SR;
    const f = 420 * 3 ** Math.min(1, x / 0.28);
    p1 += f / SR; p2 += (f * 1.5) / SR;
    const env = (x < 0.03 ? x / 0.03 : 1) * Math.exp(-x * 5);
    write(buses.fx, a + k, (Math.sin(TAU * p1) + Math.sin(TAU * p2) * 0.4) * env * gain, 0, 0.6);
  }
}

/** Low heartbeat: lub-dub. */
function heartbeat(t, gain = 0.28) {
  [0, 0.21].forEach((offset, j) => {
    const a = S(t + offset);
    for (let k = 0; k < S(0.3); k++) {
      const x = k / SR;
      const env = (x < 0.01 ? x / 0.01 : 1) * Math.exp(-x * 16);
      write(buses.hits, a + k, Math.sin(TAU * (j ? 48 : 54) * x) * env * gain * (j ? 0.7 : 1));
    }
  });
}

/** Glittering high partials for the particles and the point of light. */
function shimmer(start, end, gain = 0.03, base = 88) {
  for (let n = 0; n < 7; n++) {
    const note = base + [0, 3, 7, 10, 12, 15, 19][n];
    const f = mtof(note);
    const a = S(start + n * 0.04);
    const b = S(end);
    const offset = rand() * TAU;
    for (let i = a; i < b; i++) {
      const x = (i - a) / (b - a);
      const env = Math.sin(Math.PI * x) ** 2;
      const trem = 0.6 + 0.4 * Math.sin(TAU * (5 + n) * ((i - a) / SR) + offset);
      write(buses.bells, i, Math.sin(TAU * f * ((i - a) / SR)) * env * trem * gain, Math.sin(n * 1.7) * 0.8, 0.6);
    }
  }
}

// ------------------------------------------------------------- harmony map
const CH = {
  Dm9: { bass: 38, pad: [50, 53, 60, 64, 69], arp: [62, 65, 69, 72, 76, 72, 69, 65] },
  Bbmaj7: { bass: 34, pad: [53, 58, 62, 69], arp: [58, 62, 65, 69, 74, 69, 65, 62] },
  Fmaj7: { bass: 41, pad: [57, 60, 64, 67], arp: [60, 64, 67, 72, 76, 72, 67, 64] },
  Csus2: { bass: 36, pad: [55, 60, 62, 67], arp: [60, 62, 67, 72, 74, 72, 67, 62] },
  Gm9: { bass: 43, pad: [58, 62, 65, 69], arp: [62, 65, 69, 70, 74, 70, 69, 65] },
  Dmaj9: { bass: 38, pad: [54, 57, 61, 64, 69], arp: [62, 66, 69, 73, 76, 73, 69, 66] },
};

const CHORDS = [
  [0, T.titleIn, "Dm9"],
  [T.titleIn, T.discoverIn, "Dm9"],
  [T.discoverIn, 7.7, "Dm9"],
  [7.7, 9.7, "Bbmaj7"],
  [9.7, 11.2, "Fmaj7"],
  [11.2, T.matchIn, "Csus2"],
  [T.matchIn, 13.7, "Bbmaj7"],
  [13.7, T.duoIn, "Csus2"],
  [T.duoIn, 16.95, "Dm9"],
  [16.95, 18.95, "Bbmaj7"],
  [18.95, T.hangoutIn, "Fmaj7"],
  [T.hangoutIn, T.momentsIn, "Csus2"],
  [T.momentsIn, 22.45, "Gm9"],
  [22.45, T.pullBack, "Bbmaj7"],
  [T.pullBack, 24.7, "Bbmaj7"],
  [24.7, 25.7, "Csus2"],
  [25.7, T.black, "Dm9"],
];
const chordAt = (t) => (CHORDS.find(([a, b]) => t >= a && t < b) ?? CHORDS[CHORDS.length - 1])[2];

// grid: 120 BPM from the Discover downbeat
const BEAT = 0.5;
const beatsBetween = (a, b, step = BEAT, offset = 0) => {
  const out = [];
  const first = Math.ceil((a - T.discoverIn - offset) / step - 1e-6);
  for (let k = first; ; k++) {
    const t = T.discoverIn + offset + k * step;
    if (t >= b - 1e-6) break;
    if (t >= a - 1e-6) out.push(t);
  }
  return out;
};

// ------------------------------------------------------------ the arrangement
// 01 — intro: a dark drone, air, a heartbeat, a notification, a title pulse
pad(CH.Dm9.pad.map((n) => n - 12).concat([57]), 0, T.titleIn, { gain: 0.05, attack: 1.8, release: 0.8, cutoff: 380, cutoffEnd: 1100, air: 0.35, rev: 0.6 });
for (let t = T.studentIn; t < T.titleIn - 0.3; t += 1.0) heartbeat(t, 0.22);
shimmer(T.studentIn + 0.1, T.lockIn + 0.5, 0.012, 81);
bell(81, T.notif, { gain: 0.11, pan: -0.15 });
bell(86, T.notif + 0.09, { gain: 0.1, pan: 0.15 });
swell(T.notif + 0.2, T.titleIn, 0.2, { from: 250, to: 5000 });
impact(T.titleIn, 0.75, { sub: 52, tail: 2.4 });
pad(CH.Dm9.pad, T.titleIn, T.discoverIn, { gain: 0.035, attack: 0.3, cutoff: 700, cutoffEnd: 1400, air: 0.3, rev: 0.6 });
for (const t of beatsBetween(T.discoverIn - 0.5, T.discoverIn, 0.125)) tick(t, 3200, 0.02, 0.3);

// 02–03 — the pulse begins and builds
const sections = [
  { a: T.discoverIn, b: T.matchIn - 0.25, energy: 1 },
  { a: T.matchedText, b: T.tap, energy: 0.8 },
  { a: T.duoIn, b: T.momentsIn, energy: 1.25 },
  { a: T.momentsIn, b: T.pullBack, energy: 0.6 },
  { a: T.pullBack, b: T.black - 0.25, energy: 1.4 },
];

// pads through every section, following the chord map
for (const [a, b, name] of CHORDS) {
  if (a < T.discoverIn) continue;
  const lift = a >= T.pullBack ? 1.35 : a >= T.momentsIn ? 1.15 : 1;
  pad(CH[name].pad, a, b, { gain: 0.045 * lift, attack: a === T.matchIn ? 0.05 : 0.35, release: 0.9, cutoff: 900 * lift, cutoffEnd: 2200 * lift, air: 0.18, rev: 0.5 });
}

// bass: eighths, pumping
for (const s of sections) {
  const eighths = beatsBetween(s.a, s.b, BEAT / 2);
  eighths.forEach((t, k) => {
    const name = chordAt(t + 0.001);
    const root = CH[name].bass;
    if (s.energy < 0.7) {
      if (k % 4 === 0) bassNote(root, t, 0.9, 0.24);
      return;
    }
    const pattern = [0, 0, 12, 0, 0, 12, 0, 7];
    bassNote(root + (s.energy > 1.1 ? pattern[k % 8] : 0), t, 0.2, 0.2 * Math.min(1.2, s.energy));
  });
}

// kick, clap, hats
const drums = [
  { a: 9.7, b: T.converge, kick: 0.62, clap: true, hats: true },
  { a: T.matchedText, b: T.tap, kick: 0.45, clap: false, hats: true },
  { a: T.duoIn, b: T.momentsIn, kick: 0.66, clap: true, hats: true, shaker: true },
  { a: T.momentsIn, b: T.pullBack, kick: 0.45, halfTime: true, hats: true },
  { a: T.pullBack, b: T.black - 0.25, kick: 0.78, clap: true, hats: true, open: true },
];
for (const d of drums) {
  beatsBetween(d.a, d.b).forEach((t) => {
    const beatIndex = Math.round((t - T.discoverIn) / BEAT);
    if (!d.halfTime || beatIndex % 2 === 0) kick(t, d.kick);
    if (d.clap && beatIndex % 2 === 1) clap(t, 0.24);
  });
  if (d.hats) beatsBetween(d.a, d.b, BEAT, BEAT / 2).forEach((t) => hat(t, d.open ? 0.05 : 0.06, Boolean(d.open)));
  if (d.shaker) beatsBetween(d.a, d.b, BEAT / 4).forEach((t, k) => shaker(t, k % 2 ? 0.018 : 0.03));
}
// hats alone from 7.7 build the first section
beatsBetween(7.7, 9.7, BEAT, BEAT / 2).forEach((t) => hat(t, 0.045));

// arpeggio: sixteenths, filter opening as the film goes on
const arpSpans = [
  { a: T.wake, b: T.matchIn - 0.25, gain: 0.05, brightFrom: 0.15, brightTo: 0.6 },
  { a: T.matchedText, b: T.tap, gain: 0.045, brightFrom: 0.4, brightTo: 0.5 },
  { a: T.duoIn, b: T.momentsIn, gain: 0.055, brightFrom: 0.5, brightTo: 0.75 },
  { a: T.pullBack, b: T.black - 0.25, gain: 0.06, brightFrom: 0.6, brightTo: 0.95 },
];
for (const s of arpSpans) {
  beatsBetween(s.a, s.b, BEAT / 4).forEach((t, k) => {
    const x = (t - s.a) / (s.b - s.a);
    const tones = CH[chordAt(t + 0.001)].arp;
    pluck(tones[k % tones.length], t, { gain: s.gain * (k % 4 === 0 ? 1.15 : 0.85), bright: s.brightFrom + (s.brightTo - s.brightFrom) * x, pan: k % 2 ? 0.35 : -0.35 });
  });
}
// a warmer melody for the moments
[[T.momentsIn, 74], [T.momentsIn + 0.5, 72], [T.momentsIn + 0.75, 70], [T.momentsIn + 1.25, 69], [22.45, 74], [22.95, 77], [23.2, 76], [23.45, 74]].forEach(([t, n]) =>
  bell(n, t, { gain: 0.055, decay: 1.6, ratio: 2, index: 1.2, pan: 0.2, rev: 0.6 }),
);

// risers into the big moments
swell(11.2, T.matchIn, 0.26);
swell(T.tap - 0.25, T.duoIn, 0.12, { from: 600, to: 5000 });
swell(25.7, T.black, 0.22, { from: 500, to: 8000 });

// 04 — the match
impact(T.matchIn, 0.95, { sub: 55, tail: 2.6 });
bell(69, T.matchIn + 0.02, { gain: 0.07, decay: 1.2, pan: -0.2 });
bell(74, T.matchIn + 0.5, { gain: 0.06, decay: 1.3, pan: 0.2 });
tick(T.matchIn + 0.47, 1800, 0.05); // the heart pops
[0, 0.1, 0.2].forEach((d, i) => tick(T.matchChips + d, 2600 + i * 200, 0.035, i - 1));
tick(T.tap, 1500, 0.08);
whoosh(T.tap + 0.02, 0.5, 0.14, { up: true });

// 05 — the Duo: rooms, countdowns, reveals
[T.musicIn, T.gamesIn, T.questionsIn, T.hangoutIn, T.momentsIn].forEach((t, i) => whoosh(t - 0.12, 0.34, 0.09, { up: i % 2 === 0, pan: i % 2 ? [0.5, -0.5] : [-0.5, 0.5] }));
snap(T.musicIn + 0.22, 0.07, -0.3);
snap(T.musicIn + 0.38, 0.07, 0.3);
[[T.count3, 81], [T.count2, 83], [T.count1, 86]].forEach(([t, n]) => { tick(t, mtof(n), 0.09); bell(n, t, { gain: 0.035, decay: 5 }); });
[[T.gCount3, 81], [T.gCount2, 83], [T.gCount1, 86]].forEach(([t, n]) => { tick(t, mtof(n), 0.09); bell(n, t, { gain: 0.035, decay: 5 }); });
[T.musicReveal, T.gamesReveal].forEach((t) => {
  [86, 90, 93, 98].forEach((n, i) => bell(n, t + i * 0.045, { gain: 0.06, decay: 2.6, pan: i % 2 ? 0.3 : -0.3 }));
  shimmer(t, t + 0.7, 0.01, 86);
});
snap(T.gamesChoose, 0.08, 0.2);
[T.questionsIn + 0.3, T.questionsIn + 0.45].forEach((t, i) => tick(t, 2400 + i * 300, 0.04));
bell(78, T.hangoutIn + 0.32, { gain: 0.06, decay: 2 });

// 06 — shared moments: each lands softly
[T.moment1, T.moment2, T.moment3].forEach((t, i) => {
  snap(t + 0.05, 0.05, i - 1);
  bell(74 + [0, 3, 7][i], t + 0.05, { gain: 0.03, decay: 2.5 });
});

// 07 — back to campus
whoosh(T.pullBack, 0.8, 0.16, { up: false, pan: [0.4, -0.4] });
shimmer(T.particles, T.particles + 1.4, 0.022, 84);
whoosh(T.particles + 0.05, 0.9, 0.08, { up: true, pan: [-0.2, 0.2] });

// 08 — silence, a point of light, the name
shimmer(T.point, T.wordmark + 0.2, 0.018, 93);
swell(T.mark - 0.05, T.wordmark, 0.2, { from: 300, to: 6000 });
impact(T.wordmark, 1.0, { sub: 46, tail: 3.2 });
pad(CH.Dmaj9.pad, T.wordmark, T.end - 0.4, { gain: 0.05, attack: 0.08, release: 1.2, cutoff: 1400, cutoffEnd: 700, air: 0.25, rev: 0.7 });
bell(62, T.wordmark + 0.01, { gain: 0.06, decay: 0.9, ratio: 2, index: 1.5 });
bell(78, T.forMits, { gain: 0.035, decay: 2 });
bell(81, T.launching, { gain: 0.035, decay: 2 });
bell(85, T.line, { gain: 0.04, decay: 1.8 });

// ------------------------------------------------------------------ mixing
// sidechain: pads and bass duck under each kick
const duck = new Float32Array(N).fill(1);
for (const d of drums) {
  beatsBetween(d.a, d.b).forEach((t) => {
    const a = S(t);
    for (let k = 0; k < S(0.35); k++) {
      const x = k / S(0.35);
      const g = 1 - 0.55 * (1 - x) ** 2;
      if (a + k < N) duck[a + k] = Math.min(duck[a + k], g);
    }
  });
}

// ping-pong delay (3/16 note)
function applyDelay() {
  const d = S(0.375);
  const lp = new Biquad("lp", 3500);
  const lp2 = new Biquad("lp", 3500);
  const out = bus();
  for (let i = 0; i < N; i++) {
    const inL = delaySend.L[i];
    const inR = delaySend.R[i];
    const fbL = i >= d ? out.R[i - d] : 0;
    const fbR = i >= d ? out.L[i - d] : 0;
    out.L[i] = lp.run(inR + fbL * 0.38);
    out.R[i] = lp2.run(inL + fbR * 0.38);
  }
  for (let i = 0; i < N; i++) {
    reverbSend.L[i] += out.L[i] * 0.2;
    reverbSend.R[i] += out.R[i] * 0.2;
  }
  return out;
}

// Freeverb-style hall
function applyReverb() {
  const scale = SR / 44100;
  const combs = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617];
  const alls = [556, 441, 341, 225];
  const spread = 23;
  const run = (input, offset) => {
    const out = new Float32Array(N);
    const cs = combs.map((len) => ({ buf: new Float32Array(Math.round((len + offset) * scale * 1.3)), i: 0, store: 0 }));
    const as = alls.map((len) => ({ buf: new Float32Array(Math.round((len + offset) * scale * 1.3)), i: 0 }));
    const feedback = 0.86;
    const damp = 0.28;
    const hp = new Biquad("hp", 180);
    for (let n = 0; n < N; n++) {
      const x = hp.run(input[n]) * 0.015;
      let sum = 0;
      for (const c of cs) {
        const y = c.buf[c.i];
        c.store = y * (1 - damp) + c.store * damp;
        c.buf[c.i] = x + c.store * feedback;
        c.i = (c.i + 1) % c.buf.length;
        sum += y;
      }
      for (const a of as) {
        const b = a.buf[a.i];
        const y = -sum + b;
        a.buf[a.i] = sum + b * 0.5;
        a.i = (a.i + 1) % a.buf.length;
        sum = y;
      }
      out[n] = sum;
    }
    return out;
  };
  return { L: run(reverbSend.L, 0), R: run(reverbSend.R, spread) };
}

console.log("rendering delay and reverb…");
const delay = applyDelay();
const reverb = applyReverb();

const GAIN = { pad: 1, bass: 0.9, drums: 0.85, hats: 0.9, arp: 0.9, fx: 1, hits: 1, bells: 1 };
const master = bus();
const hp = [new Biquad("hp", 28), new Biquad("hp", 28)];
for (let i = 0; i < N; i++) {
  for (const [ch, key] of [[0, "L"], [1, "R"]]) {
    let v = 0;
    v += buses.pad[key][i] * GAIN.pad * duck[i];
    v += buses.bass[key][i] * GAIN.bass * duck[i];
    v += buses.arp[key][i] * GAIN.arp * (0.6 + 0.4 * duck[i]);
    v += buses.drums[key][i] * GAIN.drums;
    v += buses.hats[key][i] * GAIN.hats;
    v += buses.fx[key][i] * GAIN.fx;
    v += buses.hits[key][i] * GAIN.hits;
    v += buses.bells[key][i] * GAIN.bells;
    v += delay[key][i] * 0.6;
    v += reverb[key][i] * 1.0;
    master[key][i] = hp[ch].run(v);
  }
}

// the silence before the reveal is real silence (reverb tails included)
const gateA = S(T.black);
const gateB = S(T.point - 0.02);
for (let i = gateA - S(0.12); i < gateB; i++) {
  const g = i < gateA ? 1 - (i - (gateA - S(0.12))) / S(0.12) : 0;
  master.L[i] *= Math.max(0, g) * 0.02 + 0; // near-silence
  master.R[i] *= Math.max(0, g) * 0.02;
}
// final fade
const fadeA = S(T.fadeOut);
for (let i = fadeA; i < N; i++) {
  const g = 1 - (i - fadeA) / (N - fadeA);
  master.L[i] *= g * g;
  master.R[i] *= g * g;
}

// warmth and limiting: soft saturation, then peak-normalise to −1 dBFS
let peak = 0;
for (let i = 0; i < N; i++) {
  master.L[i] = Math.tanh(master.L[i] * 1.6) / Math.tanh(1.6);
  master.R[i] = Math.tanh(master.R[i] * 1.6) / Math.tanh(1.6);
  peak = Math.max(peak, Math.abs(master.L[i]), Math.abs(master.R[i]));
}
const target = 10 ** (-1 / 20);
const norm = target / peak;

// 24-bit PCM WAV
const bytes = 3;
const data = Buffer.alloc(N * 2 * bytes);
let o = 0;
for (let i = 0; i < N; i++) {
  for (const key of ["L", "R"]) {
    const v = clamp(master[key][i] * norm + (rand() - rand()) / 8388608, -1, 1);
    const s = Math.round(v * 8388607);
    data.writeIntLE(s, o, 3);
    o += 3;
  }
}
const header = Buffer.alloc(44);
header.write("RIFF", 0);
header.writeUInt32LE(36 + data.length, 4);
header.write("WAVE", 8);
header.write("fmt ", 12);
header.writeUInt32LE(16, 16);
header.writeUInt16LE(1, 20);
header.writeUInt16LE(2, 22);
header.writeUInt32LE(SR, 24);
header.writeUInt32LE(SR * 2 * bytes, 28);
header.writeUInt16LE(2 * bytes, 32);
header.writeUInt16LE(bytes * 8, 34);
header.write("data", 36);
header.writeUInt32LE(data.length, 40);
const outDir = path.resolve("public/audio");
mkdirSync(outDir, { recursive: true });
writeFileSync(path.join(outDir, "score.wav"), Buffer.concat([header, data]));
console.log(`score.wav written — peak before normalise ${peak.toFixed(3)}, gain ${norm.toFixed(3)}`);
