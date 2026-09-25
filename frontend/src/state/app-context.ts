import { createContext } from "react";
import type { ChoiceGameKind } from "@/lib/activities";
import type { MemberUser, SignInResult } from "@/services/auth/AuthService";
import type { OwnProfile, ProfileChanges } from "@/services/profiles/ProfileService";
import type {
  ActivityKind,
  AppSettings,
  Choice,
  ChoiceRound,
  ConversationStarter,
  DiscoveryPreferences,
  DiscoveryProfile,
  Duo,
  DuoId,
  DuoRoomId,
  GuessMeRound,
  HangoutPicks,
  LikeQuota,
  MessageReactionEmoji,
  MoviePickRound,
  MusicReactionEmoji,
  PlanId,
  ProfileId,
  ProfilePhoto,
  UserProfile,
} from "@/types";
import type { LastPass, LikeOutcome, SocialFlags } from "./social";

/** Who is signed in on this browser, as the server says. */
export type SessionState =
  | { status: "loading" }
  /** The API couldn't be reached to check; `message` says why in plain words. */
  | { status: "unavailable"; message: string }
  | { status: "signedOut" }
  /** Always a verified college member: sessions without a college are ended. */
  | { status: "signedIn"; user: MemberUser };

export interface AppContextValue {
  // Session
  session: SessionState;
  /** Asks the server again after "unavailable". */
  retrySession(): void;
  /**
   * The server has signed the student in (code or Google): loads their server
   * profile and what they have on this device, and reports whether the profile
   * is finished. Null when that student can't use the app yet (or the profile
   * didn't load: the session then shows the retry screen).
   */
  completeSignIn(result: SignInResult): Promise<{ onboardingComplete: boolean } | null>;
  /** The server just decided the liveness check passed: reflect it in the session. */
  completeHumanVerification(): void;
  /** Ends the session on the server (rejects with ApiError if that fails). */
  logOut(): Promise<void>;
  /** Developer tool: logs out and erases every student's data on this device. */
  resetDemo(): Promise<void>;

  // Account and profile
  onboardingComplete: boolean;
  currentUser: UserProfile | null;
  settings: AppSettings;
  plan: PlanId | null;
  /** The signed-in student's verified email, when someone is signed in. */
  accountEmail: string | null;
  /** Records the chosen plan and refills likes (demo: no payment). */
  choosePlan(planId: PlanId): void;
  /** The server created the profile at the end of onboarding. */
  completeOnboarding(profile: OwnProfile): void;
  /** Edit profile, on the server (rejects with ApiError: profile_invalid, profile_version_conflict…). */
  saveProfile(changes: ProfileChanges): Promise<void>;
  /** The profile's photos, from the server, in order (the first is the main photo). */
  profilePhotos: readonly ProfilePhoto[];
  /** Saves the photos and their order on the server; photos left out are deleted. */
  saveProfilePhotos(ids: readonly string[]): Promise<void>;
  updateSettings(patch: Partial<AppSettings>): void;
  /** Developer reset: discovery history, matches, Duos and filters; likes refill. */
  resetDiscoveryDemo(): void;

  // Discovery
  preferences: DiscoveryPreferences;
  updatePreferences(patch: Partial<DiscoveryPreferences>): void;
  likedIds: readonly ProfileId[];
  passedIds: readonly ProfileId[];
  blockedIds: readonly ProfileId[];
  lastPass: LastPass | null;
  /** Current quota, already refilled if its period rolled over. */
  likeQuota: LikeQuota;
  /** Likes `profile`; a like from someone who likes you back is a match. */
  likeProfile(profile: DiscoveryProfile): LikeOutcome;
  passProfile(profile: DiscoveryProfile): void;
  /** Takes back the last pass; returns the restored profile id. */
  undoPass(): ProfileId | null;
  /** Hides a reported profile from discovery. */
  hideProfile(profileId: ProfileId): void;
  blockProfile(profileId: ProfileId): void;
  /** Lets a blocked student back into discovery (their old Duo stays ended). */
  unblockProfile(profileId: ProfileId): void;

  // Duos
  duos: readonly Duo[];
  /** Advances whenever a simulated partner event fires (typing, replies, answers). */
  clock: number;
  markDuoSeen(duoId: DuoId): void;
  /** The Duo home has shown its newest moments. */
  markMomentsSeen(duoId: DuoId): void;
  setDuoMuted(duoId: DuoId, muted: boolean): void;
  unmatch(duoId: DuoId): void;

  // Conversation
  sendMessage(duoId: DuoId, text: string): void;
  retryMessage(duoId: DuoId, messageId: string): void;
  setStarter(duoId: DuoId, starter: ConversationStarter | null): void;
  reactToMessage(duoId: DuoId, messageId: string, emoji: MessageReactionEmoji): void;

  // Activities
  /** Starts (or resumes) This or That / Would You Rather; returns the run id. */
  startChoiceGame(duoId: DuoId, kind: ChoiceGameKind): string | null;
  /** Records the viewer's pick; returns the round with the partner's pick. */
  answerChoiceGame(
    duoId: DuoId,
    kind: ChoiceGameKind,
    runId: string,
    questionId: string,
    mine: Choice,
  ): ChoiceRound | null;
  startTwoTruths(duoId: DuoId): string | null;
  guessTwoTruths(duoId: DuoId, runId: string, guess: number): void;
  startGuessMe(duoId: DuoId): string | null;
  answerGuessMe(duoId: DuoId, runId: string, round: GuessMeRound): void;
  lockOurQuestion(duoId: DuoId, questionId: string, answer: string): string | null;
  lockCampusMemory(duoId: DuoId, promptId: string, answer: string): string | null;
  lockHangout(duoId: DuoId, picks: HangoutPicks): string | null;
  lockBingo(duoId: DuoId, marks: string[]): string | null;
  lockSongSwap(duoId: DuoId, trackId: string): string | null;
  revealRun(duoId: DuoId, runId: string): void;
  savePlan(duoId: DuoId, runId: string): void;
  /** One round of "What should we watch?"; returns both picks. */
  pickMovie(
    duoId: DuoId,
    optionIds: string[],
    mine: string,
  ): { runId: string; round: MoviePickRound } | null;
  /** Settles on a film: `together` when you both picked the same one. */
  chooseMovie(duoId: DuoId, runId: string, movieId: string, together: boolean): void;
  clearMovie(duoId: DuoId): void;

  // Rooms
  enterRoom(duoId: DuoId, room: DuoRoomId): void;
  leaveRoom(duoId: DuoId, room: DuoRoomId): void;
  playQueueItem(duoId: DuoId, itemId: string): void;
  addToQueue(duoId: DuoId, trackId: string): void;
  reactToTrack(duoId: DuoId, trackId: string, emoji: MusicReactionEmoji): void;
  saveMusicPosition(duoId: DuoId, positionMs: number): void;
  /** The viewer pressed play or pause; the partner follows if they're in the room. */
  mediaChanged(duoId: DuoId, media: "music" | "movie", playing: boolean, trackId?: string): void;
  saveMoviePosition(duoId: DuoId, positionMs: number): void;
  setSubtitles(duoId: DuoId, on: boolean): void;
  /** "That scene…": you both reacted; keeps a moment and a starter. */
  discussScene(duoId: DuoId, movieId: string): void;

  // Invitations
  sendInvitation(duoId: DuoId, room: DuoRoomId, activity: ActivityKind | null): string | null;
  respondToInvitation(duoId: DuoId, invitationId: string, accept: boolean): void;

  flags: SocialFlags;
  setFlag(flag: keyof SocialFlags): void;
}

export const AppContext = createContext<AppContextValue | null>(null);
