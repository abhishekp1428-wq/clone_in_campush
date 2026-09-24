import type { ChoiceQuestion } from "@/data/duoActivities";
import type { PartnerPace } from "@/data/partnerScripts";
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

export type { PartnerPace };

/** A partner's answer and how long it takes to arrive (ms). */
export interface PartnerAnswer<T> {
  value: T;
  delayMs: number;
}

export interface PartnerReply {
  text: string;
  /** From the viewer's message until "typing…" shows. */
  typingAfterMs: number;
  /** From the viewer's message until the reply lands. */
  replyAfterMs: number;
}

export interface PartnerTwoTruths {
  statements: string[];
  lieIndex: number;
}

/**
 * The other person's side of a Duo. A production build would read these from
 * the real partner in real time; the prototype simulates them, deterministically:
 * the same profile always behaves the same way, and choices follow that
 * profile's own onboarding answers.
 */
export interface DuoPartnerService {
  /** "live" partners respond within a couple of seconds; "later" ones after a while. */
  pace(profile: DiscoveryProfile): PartnerPace;
  /** How long a live partner takes to join a room with the viewer (ms). */
  joinDelayMs(profile: DiscoveryProfile, seed: string): number;
  /** How long a live partner takes over a choice before it's revealed (ms). */
  thinkingMs(profile: DiscoveryProfile, seed: string): number;

  choice(profile: DiscoveryProfile, question: ChoiceQuestion): Choice;
  ourQuestionAnswer(profile: DiscoveryProfile, questionId: string): PartnerAnswer<string>;
  campusMemoryAnswer(profile: DiscoveryProfile, promptId: string): PartnerAnswer<string>;
  hangoutPicks(profile: DiscoveryProfile): PartnerAnswer<HangoutPicks>;
  bingoMarks(profile: DiscoveryProfile): PartnerAnswer<string[]>;
  twoTruths(profile: DiscoveryProfile): PartnerTwoTruths;
  /** The song they pick for the viewer, from the viewer's own answers. */
  songFor(
    profile: DiscoveryProfile,
    viewer: ContextTraits | null,
    exclude: readonly string[],
  ): PartnerAnswer<string>;
  /** Their pick among `optionIds` in a round of "What should we watch?". */
  moviePick(profile: DiscoveryProfile, optionIds: readonly string[]): string;
  /** How they react to a track, or null if it isn't their thing. */
  trackReaction(profile: DiscoveryProfile, trackId: string): MusicReactionEmoji | null;
  /** A song they add to the queue after the viewer adds one, or null. */
  queueReply(profile: DiscoveryProfile, queued: readonly string[]): string | null;
  /** Their reaction to one of the viewer's messages, or null. */
  messageReaction(profile: DiscoveryProfile, message: Message): MessageReactionEmoji | null;
  /** Their reactions while watching `movieId` together, by screening position. */
  screeningReactions(
    profile: DiscoveryProfile,
    movieId: string,
  ): readonly { atMs: number; emoji: string }[];
  /** The room they'll invite the viewer to once the Duo gets going. */
  inviteRoom(profile: DiscoveryProfile): DuoRoomId;
  acceptsInvitation(profile: DiscoveryProfile, room: DuoRoomId): boolean;
  /** The next chat reply, or null once the partner has said enough for now. */
  nextReply(profile: DiscoveryProfile, repliesSoFar: number): PartnerReply | null;
}
