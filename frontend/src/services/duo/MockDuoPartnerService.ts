// Deterministic stand-in for the other person in a Duo. Choices follow the
// profile's own answers (a hiker leans "Mountains", a music lover reacts to
// songs), so results feel consistent; the same profile always behaves the same
// way. "Later" partners answer after a while instead of within seconds.
import {
  CAMPUS_BINGO,
  FALLBACK_TWO_TRUTHS,
  type ChoiceQuestion,
} from "@/data/duoActivities";
import { MOVIES } from "@/data/movies";
import { MUSIC_TRACKS } from "@/data/music";
import {
  FALLBACK_ANSWER,
  FALLBACK_SCRIPT,
  PARTNER_SCRIPTS,
  type PartnerPace,
  type PartnerScript,
} from "@/data/partnerScripts";
import { stableHash } from "@/lib/hash";
import { leanScore } from "@/lib/media";
import type { ContextTraits } from "@/lib/sharedContext";
import type {
  Choice,
  DiscoveryProfile,
  DuoRoomId,
  HangoutPicks,
  Message,
  MessageReactionEmoji,
  MusicReactionEmoji,
} from "@/types";
import type {
  DuoPartnerService,
  PartnerAnswer,
  PartnerReply,
  PartnerTwoTruths,
} from "./DuoPartnerService";

/** How long a "later" partner takes to answer an activity. */
const LATER_ANSWER_MS = 15_000;
/** Chat: live partners type within a second and reply within ~1.8 s. */
const LIVE_TYPING_MS: readonly [number, number] = [550, 900];
const LIVE_REPLY_MS: readonly [number, number] = [1300, 1800];
const LATER_TYPING_MS = 6_000;
const LATER_REPLY_MS = 9_000;
/** Room joins and activity answers from live partners. */
const JOIN_MS: readonly [number, number] = [700, 1500];
const THINK_MS: readonly [number, number] = [1000, 2500];
/** Bingo marks a partner makes: never too few to be fun, never all of them. */
const BINGO_MARKS: readonly [number, number] = [4, 6];

const WHERE_BY_HANGOUT: Readonly<Partial<Record<string, string>>> = {
  "Coffee & conversation": "Coffee",
  "Campus walk": "Campus walk",
  "Canteen date": "Canteen",
  "Study together": "Coffee",
  "Watch a movie": "Movie",
  "Try something new": "Campus event",
  "Campus event": "Campus event",
  "Food hunt": "Food hunt",
  "Sports / game": "Sports",
  "Sunset & talk": "Campus walk",
};

const MOOD_BY_VIBE: Readonly<Partial<Record<string, string>>> = {
  Calm: "Chill",
  Chill: "Chill",
  Adventurous: "Adventurous",
  Competitive: "Adventurous",
  Spontaneous: "Spontaneous",
  Funny: "Spontaneous",
  Social: "Spontaneous",
  Thoughtful: "Long conversation",
  Curious: "Long conversation",
  Introverted: "Long conversation",
  Creative: "Long conversation",
  Ambitious: "Long conversation",
};

const WHEN_BY_RHYTHM: Readonly<Partial<Record<string, string>>> = {
  "Labs & late nights": "Evening",
  "Hostel chill": "Evening",
  "Music & creative stuff": "Evening",
  "Library regular": "After class",
  "Café & conversations": "After class",
  "Clubs & events": "Weekend",
  "Always exploring": "Weekend",
  "Sports & fitness": "Weekend",
};

/** Up to two distinct mapped values, in the profile's own order. */
function mapped(
  values: readonly string[],
  table: Readonly<Partial<Record<string, string>>>,
  fallback: string,
): string[] {
  const result: string[] = [];
  for (const value of values) {
    const target = table[value];
    if (target && !result.includes(target)) result.push(target);
  }
  return (result.length > 0 ? result : [fallback]).slice(0, 2);
}

/** A stable number in [min, max] for `seed`. */
function between([min, max]: readonly [number, number], seed: string): number {
  return min + (stableHash(seed) % (max - min + 1));
}

function traitsOf(profile: ContextTraits): Set<string> {
  return new Set([
    ...profile.interests,
    ...profile.vibes,
    ...profile.campusRhythm,
    ...profile.firstHangout,
  ]);
}

/** The best-leaning item for `traits`, ties broken by a stable hash. */
function best<T extends { id: string; leans: readonly string[] }>(
  items: readonly T[],
  traits: ReadonlySet<string>,
  seed: string,
): T | undefined {
  let winner: T | undefined;
  let winnerScore = -1;
  let winnerTie = -1;
  for (const item of items) {
    const score = leanScore(item.leans, traits);
    const tie = stableHash(`${seed}:${item.id}`);
    if (score > winnerScore || (score === winnerScore && tie > winnerTie)) {
      winner = item;
      winnerScore = score;
      winnerTie = tie;
    }
  }
  return winner;
}

function scriptFor(profile: DiscoveryProfile): PartnerScript {
  return PARTNER_SCRIPTS[profile.id] ?? FALLBACK_SCRIPT;
}

export class MockDuoPartnerService implements DuoPartnerService {
  pace(profile: DiscoveryProfile): PartnerPace {
    return scriptFor(profile).pace;
  }

  joinDelayMs(profile: DiscoveryProfile, seed: string): number {
    return between(JOIN_MS, `join:${profile.id}:${seed}`);
  }

  thinkingMs(profile: DiscoveryProfile, seed: string): number {
    return between(THINK_MS, `think:${profile.id}:${seed}`);
  }

  /** How long an activity answer takes: a few seconds live, a while "later". */
  private answerDelay(profile: DiscoveryProfile, seed: string): number {
    return this.pace(profile) === "later" ? LATER_ANSWER_MS : this.thinkingMs(profile, seed);
  }

  choice(profile: DiscoveryProfile, question: ChoiceQuestion): Choice {
    const traits = traitsOf(profile);
    const a = leanScore(question.options[0].leans, traits);
    const b = leanScore(question.options[1].leans, traits);
    if (a !== b) return a > b ? 0 : 1;
    return stableHash(`${profile.id}:${question.id}`) % 2 === 0 ? 0 : 1;
  }

  ourQuestionAnswer(profile: DiscoveryProfile, questionId: string): PartnerAnswer<string> {
    return {
      value: scriptFor(profile).answers[questionId] ?? FALLBACK_ANSWER,
      delayMs: this.answerDelay(profile, questionId),
    };
  }

  campusMemoryAnswer(profile: DiscoveryProfile, promptId: string): PartnerAnswer<string> {
    return this.ourQuestionAnswer(profile, promptId);
  }

  hangoutPicks(profile: DiscoveryProfile): PartnerAnswer<HangoutPicks> {
    return {
      value: {
        where: mapped(profile.firstHangout, WHERE_BY_HANGOUT, "Coffee"),
        mood: mapped(profile.vibes, MOOD_BY_VIBE, "Chill"),
        when: mapped(profile.campusRhythm, WHEN_BY_RHYTHM, "Evening"),
      },
      delayMs: this.answerDelay(profile, "hangout"),
    };
  }

  bingoMarks(profile: DiscoveryProfile): PartnerAnswer<string[]> {
    const traits = traitsOf(profile);
    const ranked = [...CAMPUS_BINGO].sort(
      (a, b) =>
        leanScore(b.leans, traits) - leanScore(a.leans, traits) ||
        stableHash(`${profile.id}:${b.id}`) - stableHash(`${profile.id}:${a.id}`),
    );
    const leaning = ranked.filter((item) => leanScore(item.leans, traits) > 0).length;
    const count = Math.max(BINGO_MARKS[0], Math.min(BINGO_MARKS[1], leaning));
    return {
      value: ranked.slice(0, count).map((item) => item.id),
      delayMs: this.answerDelay(profile, "bingo"),
    };
  }

  twoTruths(profile: DiscoveryProfile): PartnerTwoTruths {
    const script = scriptFor(profile).twoTruths ?? FALLBACK_TWO_TRUTHS;
    return { statements: [...script.statements], lieIndex: script.lieIndex };
  }

  songFor(
    profile: DiscoveryProfile,
    viewer: ContextTraits | null,
    exclude: readonly string[],
  ): PartnerAnswer<string> {
    const candidates = MUSIC_TRACKS.filter((track) => !exclude.includes(track.id));
    const pick = best(
      candidates.length > 0 ? candidates : MUSIC_TRACKS,
      traitsOf(viewer ?? profile),
      `swap:${profile.id}`,
    );
    return {
      value: pick?.id ?? MUSIC_TRACKS[0]?.id ?? "",
      delayMs: this.answerDelay(profile, "song"),
    };
  }

  moviePick(profile: DiscoveryProfile, optionIds: readonly string[]): string {
    const options = MOVIES.filter((movie) => optionIds.includes(movie.id));
    return best(options, traitsOf(profile), `movie:${profile.id}`)?.id ?? optionIds[0] ?? "";
  }

  trackReaction(profile: DiscoveryProfile, trackId: string): MusicReactionEmoji | null {
    const track = MUSIC_TRACKS.find((candidate) => candidate.id === trackId);
    if (!track || leanScore(track.leans, traitsOf(profile)) === 0) return null;
    const palette: readonly MusicReactionEmoji[] = profile.vibes.includes("Funny")
      ? ["😂", "🔥", "♥"]
      : ["♥", "✨", "🔥"];
    return palette[stableHash(`react:${profile.id}:${trackId}`) % palette.length] ?? "♥";
  }

  queueReply(profile: DiscoveryProfile, queued: readonly string[]): string | null {
    const candidates = MUSIC_TRACKS.filter((track) => !queued.includes(track.id));
    return best(candidates, traitsOf(profile), `queue:${profile.id}`)?.id ?? null;
  }

  messageReaction(profile: DiscoveryProfile, message: Message): MessageReactionEmoji | null {
    if (message.from !== "me") return null;
    const text = message.text.toLowerCase();
    if (/haha|lol|😂|🤣|funny/.test(text)) return "😂";
    if (/❤|😍|🥹|love|cute/.test(text)) return "❤️";
    const roll = stableHash(`msg-react:${profile.id}:${message.id}`) % 4;
    if (roll === 0) return "✨";
    if (roll === 1) return "👍";
    return null;
  }

  screeningReactions(
    profile: DiscoveryProfile,
    movieId: string,
  ): readonly { atMs: number; emoji: string }[] {
    const movie = MOVIES.find((candidate) => candidate.id === movieId);
    if (!movie) return [];
    const warm = leanScore(movie.leans, traitsOf(profile)) > 0;
    const laugh = profile.vibes.includes("Funny") || movie.genre.includes("Comedy");
    // A few reactions, spread through the screening; always one at "that scene".
    return [
      { atMs: movie.screeningMs * 0.28, emoji: laugh ? "😂" : "❤️" },
      { atMs: movie.moment.atMs + 1200, emoji: "😮" },
      ...(warm ? [{ atMs: movie.screeningMs * 0.82, emoji: "❤️" }] : []),
    ];
  }

  inviteRoom(profile: DiscoveryProfile): DuoRoomId {
    const scripted = scriptFor(profile).inviteRoom;
    if (scripted) return scripted;
    if (profile.interests.includes("Music")) return "music";
    if (profile.interests.includes("Movies")) return "movie";
    if (profile.interests.includes("Gaming")) return "games";
    return "questions";
  }

  acceptsInvitation(profile: DiscoveryProfile, room: DuoRoomId): boolean {
    return !(scriptFor(profile).declines ?? []).includes(room);
  }

  nextReply(profile: DiscoveryProfile, repliesSoFar: number): PartnerReply | null {
    const script = scriptFor(profile);
    const text = script.replies[repliesSoFar];
    if (text === undefined) return null;
    if (script.pace === "later") {
      return { text, typingAfterMs: LATER_TYPING_MS, replyAfterMs: LATER_REPLY_MS };
    }
    const seed = `${profile.id}:${repliesSoFar}`;
    return {
      text,
      typingAfterMs: between(LIVE_TYPING_MS, `type:${seed}`),
      replyAfterMs: between(LIVE_REPLY_MS, `reply:${seed}`),
    };
  }
}
