// Shared context: what two students have in common, and the words for it.
//
// In Discover the server finds the signals (kinds and shared values, most useful
// first) and `describeSignal` words them. Inside a Duo they are still derived
// here from both profiles. Weights stay internal: the UI shows human sentences,
// never a score.
import { intentCopy } from "@/config/onboarding";
import { isIntentId } from "@/lib/intent";
import type { IntentId, IntentValue } from "@/types";

/** The profile fields shared context compares. Both the viewer and others have them. */
export interface ContextTraits {
  interests: readonly string[];
  vibes: readonly string[];
  campusRhythm: readonly string[];
  firstHangout: readonly string[];
  intention: IntentValue;
}

// Branch and year are never compared in front of anyone: the server uses them to
// order Discover, and they never leave it.
export type SharedSignalKind = "hangout" | "intention" | "interests" | "rhythm" | "vibe";

export interface SharedSignal {
  kind: SharedSignalKind;
  /** Full sentence, e.g. "You both chose Coffee & conversation." */
  sentence: string;
  /** Compact reason, e.g. "3 shared interests". */
  short: string;
  /** The shared values, for chips. */
  values: readonly string[];
}

/** A signal derived on the device, with its internal ordering weight. */
interface WeightedSignal extends SharedSignal {
  weight: number;
}

/**
 * The words for one signal. For a signal the server found this is all the app
 * adds; the server's order is kept. Null for a kind or value this build can't
 * word (a newer server), which is then simply not shown.
 */
export function describeSignal(
  kind: SharedSignalKind,
  values: readonly string[],
): SharedSignal | null {
  const [first] = values;
  if (first === undefined) return null;
  switch (kind) {
    case "interests":
      return {
        kind,
        sentence: `You both like ${listPhrase(values.slice(0, 3))}.`,
        short: values.length === 1 ? `You both like ${first}` : `${values.length} shared interests`,
        values,
      };
    case "hangout":
      return {
        kind,
        sentence: `You both chose ${listPhrase(values)}.`,
        short: `You both chose ${first}`,
        values,
      };
    case "intention": {
      if (!isIntentId(first)) return null;
      const copy = intentCopy(first);
      return { kind, sentence: copy.together, short: "Looking for the same thing", values: [copy.label] };
    }
    case "rhythm":
      return {
        kind,
        sentence: RHYTHM_SENTENCES[first] ?? "You have a similar campus rhythm.",
        short: "Similar campus rhythm",
        values,
      };
    case "vibe": {
      const lower = values.map((vibe) => vibe.toLowerCase());
      return {
        kind,
        sentence: `You're both ${listPhrase(lower)}.`,
        short: `Both ${lower[0] ?? ""}`,
        values,
      };
    }
  }
}

function weighted(
  kind: SharedSignalKind,
  values: readonly string[],
  weight: number,
): WeightedSignal | null {
  const signal = describeSignal(kind, values);
  return signal ? { ...signal, weight } : null;
}

const KIND_ORDER: readonly SharedSignalKind[] = [
  "hangout",
  "interests",
  "intention",
  "rhythm",
  "vibe",
];

/** Open-ended intents say less about two people when they match, so they weigh less. */
const OPEN_ENDED_INTENTS: readonly IntentId[] = ["open_to_seeing_where_it_goes", "just_exploring"];

const RHYTHM_SENTENCES: Readonly<Partial<Record<string, string>>> = {
  "Café & conversations": "You're both café-and-conversation people.",
  "Library regular": "You're both library regulars.",
  "Sports & fitness": "You both make time for sports & fitness.",
  "Clubs & events": "You're both into clubs & events.",
  "Labs & late nights": "You both know labs & late nights.",
  "Music & creative stuff": "You're both into music & creative stuff.",
  "Hostel chill": "You both love a good hostel chill.",
  "Always exploring": "You're both always exploring.",
};

function overlap(a: readonly string[], b: readonly string[]): string[] {
  const other = new Set(b);
  return a.filter((value) => other.has(value));
}

/** "A", "A and B", "A, B and C". */
export function listPhrase(values: readonly string[]): string {
  if (values.length <= 1) return values[0] ?? "";
  return `${values.slice(0, -1).join(", ")} and ${values[values.length - 1] ?? ""}`;
}

function interestSignal(shared: string[]): WeightedSignal | null {
  const weight = shared.length >= 3 ? 6.5 : shared.length === 2 ? 5 : 3.5;
  return shared.length === 0 ? null : weighted("interests", shared, weight);
}

function hangoutSignal(shared: string[]): WeightedSignal | null {
  return shared.length === 0 ? null : weighted("hangout", shared, 6 + 0.5 * (shared.length - 1));
}

/** Two answers in someone's own words are never "the same" — only our intents compare. */
function intentionSignal(a: IntentValue, b: IntentValue): WeightedSignal | null {
  if (a === "" || a === "custom" || a !== b) return null;
  return weighted("intention", [a], OPEN_ENDED_INTENTS.includes(a) ? 2.5 : 5.5);
}

function rhythmSignal(shared: string[]): WeightedSignal | null {
  return shared.length === 0 ? null : weighted("rhythm", shared, 4 + 0.5 * (shared.length - 1));
}

function vibeSignal(shared: string[]): WeightedSignal | null {
  return shared.length === 0 ? null : weighted("vibe", shared, 2 + 0.5 * (shared.length - 1));
}

/**
 * Everything `viewer` and `other` have in common, most useful first.
 * Returns an empty list when there's no viewer (e.g. a signed-out preview).
 */
export function deriveSharedSignals(
  viewer: ContextTraits | null,
  other: ContextTraits,
): SharedSignal[] {
  if (!viewer) return [];
  const candidates = [
    hangoutSignal(overlap(other.firstHangout, viewer.firstHangout)),
    interestSignal(overlap(other.interests, viewer.interests)),
    intentionSignal(viewer.intention, other.intention),
    rhythmSignal(overlap(other.campusRhythm, viewer.campusRhythm)),
    vibeSignal(overlap(other.vibes, viewer.vibes)),
  ];
  const signals = candidates.filter(
    (signal): signal is WeightedSignal => signal !== null,
  );
  return signals.sort(
    (a, b) =>
      b.weight - a.weight || KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind),
  );
}

/** What two students share, field by field, plus the few signals worth saying out loud. */
export interface SharedContext {
  sharedInterests: string[];
  sharedVibe: string[];
  sharedCampusRhythm: string[];
  sharedIntent: boolean;
  sharedHangoutPreference: string[];
  /** Most meaningful first. */
  signals: SharedSignal[];
  /** 2–4 values to show as chips. */
  highlights: string[];
}

/** Everything `a` and `b` have in common. Duo, Discover and the recommendations all use this. */
export function getSharedContext(a: ContextTraits | null, b: ContextTraits): SharedContext {
  const signals = deriveSharedSignals(a, b);
  return {
    sharedInterests: a ? overlap(b.interests, a.interests) : [],
    sharedVibe: a ? overlap(b.vibes, a.vibes) : [],
    sharedCampusRhythm: a ? overlap(b.campusRhythm, a.campusRhythm) : [],
    sharedIntent:
      !!a && a.intention !== "" && a.intention !== "custom" && a.intention === b.intention,
    sharedHangoutPreference: a ? overlap(b.firstHangout, a.firstHangout) : [],
    signals,
    highlights: sharedChips(signals, 4),
  };
}

/**
 * The shared values worth showing as chips, most useful first. Takes one value
 * from each kind of signal before a second from any, so a long list of shared
 * interests doesn't crowd out a shared hangout idea or year.
 */
export function sharedChips(signals: readonly SharedSignal[], max = 4): string[] {
  const chips: string[] = [];
  const keys = new Set<string>();
  const depth = Math.max(0, ...signals.map((signal) => signal.values.length));
  for (let round = 0; round < depth; round++) {
    for (const signal of signals) {
      const value = signal.values[round];
      if (value !== undefined && !keys.has(chipKey(value))) {
        keys.add(chipKey(value));
        chips.push(value);
      }
      if (chips.length >= max) return chips;
    }
  }
  return chips;
}

/**
 * Words the onboarding lists spell two ways for one thing: campus rhythm says
 * "Café & conversations" where first hangouts say "Coffee & conversation".
 */
const SAME_WORD: Readonly<Record<string, string>> = { cafe: "coffee" };

/** One key per thing: no accents, case, edge spaces or plural, and one spelling per word. */
function chipKey(label: string): string {
  return label
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .map((word) => {
      const singular = word.length > 3 ? word.replace(/s$/, "") : word;
      return SAME_WORD[singular] ?? singular;
    })
    .join(" ");
}

/** Shown when two people have nothing obvious in common yet. */
export const NO_SHARED_REASON = "Someone from another corner of campus";

/** The same reasons, from signals the server already found (most useful first). */
export function whyFromSignals(signals: readonly SharedSignal[], max = 3): string[] {
  const reasons = signals.slice(0, max).map((signal) => signal.short);
  return reasons.length > 0 ? reasons : [NO_SHARED_REASON];
}

/** One line built from the top reasons: "3 shared interests · same year". */
export function whySummary(signals: readonly SharedSignal[]): string {
  const [first, second] = signals;
  if (!first) return NO_SHARED_REASON;
  if (!second) return first.short;
  return `${first.short} · ${lowerFirst(second.short)}`;
}

/** "You both chose X." → "you both chose X", for use mid-sentence. */
export function asClause(sentence: string): string {
  return lowerFirst(sentence.replace(/[.!]$/, ""));
}

function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}
