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
  DuoPresence,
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
import type { LikeOutcome } from "@/services/likes/LikesService";
import type { RealtimeStatus } from "@/services/realtime/RealtimeClient";
import type { SocialFlags } from "./social";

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
  /** Logs out and erases everything this app saved on this device (the account stays on the server). */
  clearThisDevice(): Promise<void>;

  // Account and profile
  onboardingComplete: boolean;
  currentUser: UserProfile | null;
  settings: AppSettings;
  /** The student's plan, as the server decides it (null until it has answered). */
  plan: PlanId | null;
  /** The signed-in student's verified email, when someone is signed in. */
  accountEmail: string | null;
  /** The plan step after onboarding was seen (choosing there doesn't buy anything yet). */
  planStepDone: boolean;
  finishPlanStep(): void;
  /** The server created the profile at the end of onboarding. */
  completeOnboarding(profile: OwnProfile): void;
  /** Edit profile, on the server (rejects with ApiError: profile_invalid, profile_version_conflict…). */
  saveProfile(changes: ProfileChanges): Promise<void>;
  /** The profile's photos, from the server, in order (the first is the main photo). */
  profilePhotos: readonly ProfilePhoto[];
  /** Saves the photos and their order on the server; photos left out are deleted. */
  saveProfilePhotos(ids: readonly string[]): Promise<void>;
  updateSettings(patch: Partial<AppSettings>): void;
  /** Clears the Duos kept on this device (likes and matches are the server's). */
  clearDeviceDuos(): void;

  // Discovery
  /** "Show me" and the filters, as saved on the server. */
  preferences: DiscoveryPreferences;
  /** Saves them on the server (rejects with ApiError: filters_invalid, network…). */
  updatePreferences(patch: Partial<DiscoveryPreferences>): Promise<void>;
  /** Likes this period, from the server (null until it has answered). */
  likeQuota: LikeQuota | null;
  /** Likes someone on the server; the outcome decides what the screen does next. */
  likeProfile(profile: DiscoveryProfile): Promise<LikeOutcome>;
  /** Reads the matches from the server again (new ones made on the other side). */
  refreshMatches(): Promise<void>;
  /** Blocks someone on the server; their Duo goes too. */
  blockProfile(profileId: ProfileId): Promise<void>;
  /** Lets a blocked student back into Discover as someone new (their old Duo stays ended). */
  unblockProfile(profileId: ProfileId): Promise<void>;

  // Duos
  duos: readonly Duo[];
  /** Advances whenever a simulated partner event fires (typing, replies, answers). */
  clock: number;
  /** The live connection: "open", or "reconnecting" while it's down. */
  realtimeStatus: RealtimeStatus;
  /** Where the other person in a Duo is, as the server said (offline until it has). */
  presenceOf(duoId: DuoId): DuoPresence;
  /** Checks one Duo with the server (on opening it): its partner, and whether it ended. */
  syncDuo(duoId: DuoId, signal?: AbortSignal): Promise<void>;
  markDuoSeen(duoId: DuoId): void;
  /** The Duo home has shown its newest moments. */
  markMomentsSeen(duoId: DuoId): void;
  /** Saved on the server; rejects (and moves the switch back) if that fails. */
  setDuoMuted(duoId: DuoId, muted: boolean): Promise<void>;
  unmatch(duoId: DuoId): void;

  // Conversation
  /** The chat opened (or the app reconnected): load the newest messages, or what's new. */
  openConversation(duoId: DuoId): Promise<void>;
  /** Everything loaded in this chat has been seen: tell the server (read receipts). */
  readConversation(duoId: DuoId): void;
  /** The student is typing (the other person sees "typing…"). */
  sendTyping(duoId: DuoId): void;
  /** Whether the other person is typing in this Duo right now. */
  isPartnerTyping(duoId: DuoId): boolean;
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
