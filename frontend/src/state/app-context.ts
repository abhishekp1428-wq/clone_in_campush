import { createContext } from "react";
import type { MemberUser, SignInResult } from "@/services/auth/AuthService";
import type { OwnProfile, ProfileChanges } from "@/services/profiles/ProfileService";
import type {
  ActivityAnswer,
  ActivityKind,
  AppSettings,
  ConversationStarter,
  DiscoveryPreferences,
  DiscoveryProfile,
  Duo,
  DuoActivityRun,
  DuoId,
  DuoPresence,
  DuoRoomId,
  LikeQuota,
  MessageReactionEmoji,
  MusicReactionEmoji,
  SceneReactionKind,
  PlanId,
  ProfileId,
  ProfilePhoto,
  UserProfile,
} from "@/types";
import type { LikeOutcome, LikeSource } from "@/services/likes/LikesService";
import type { MovieEmoji, RealtimeStatus } from "@/services/realtime/RealtimeClient";
import type { MediaCommand } from "@/services/rooms/RoomsService";
import type { SocialFlags } from "./social";

/** Who is signed in on this browser, as the server says. */
export type SessionState =
  | { status: "loading" }
  /** The API couldn't be reached to check; `message` says why in plain words. */
  | { status: "unavailable"; message: string }
  | { status: "signedOut" }
  /** Signed in, and the server knows which campus: the app proper. */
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
  /** The server approved the student's card (marks the session as id-verified). */
  completeIdVerification(): void;
  /** Ends the session on the server (rejects with ApiError if that fails). */
  logOut(): Promise<void>;
  /** Logs out and erases everything this app saved on this device (the account stays on the server). */
  clearThisDevice(): Promise<void>;
  /** Deletes the account on the server, then everything this device saved. */
  deleteAccount(confirm: string): Promise<void>;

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
  /** Re-reads the like quota and plan from the server. */
  refreshQuota: () => void;
  /** Likes someone on the server; the outcome decides what the screen does next. */
  likeProfile(
    profile: DiscoveryProfile,
    options?: { source?: LikeSource },
  ): Promise<LikeOutcome>;
  /** Reads the matches from the server again (new ones made on the other side). */
  refreshMatches(): Promise<void>;
  /** Blocks someone on the server; their Duo goes too. */
  blockProfile(profileId: ProfileId): Promise<void>;
  /** Lets a blocked student back into Discover as someone new (their old Duo stays ended). */
  unblockProfile(profileId: ProfileId): Promise<void>;

  // Duos
  duos: readonly Duo[];
  /** Duos whose other person deleted their account: shown as "Deleted account". */
  deletedPartnerDuos: ReadonlySet<DuoId>;
  /** The time, refreshed every minute (for words like "an hour ago"). */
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
  /** The viewer's own After dark switch, saved on the server; rejects (and moves back) on failure. */
  setDuoAfterDark(duoId: DuoId, on: boolean): Promise<void>;
  /** Proposes a name for the Duo (the other member accepts it); rejects with why it can't be one. */
  proposeDuoName(duoId: DuoId, name: string): Promise<void>;
  /** Accepts or declines the name waiting for an answer. */
  answerDuoName(duoId: DuoId, accept: boolean): Promise<void>;
  /** The viewer's own leaderboard switches for the Duo. */
  setDuoBoard(duoId: DuoId, change: { hidden?: boolean; showName?: boolean }): Promise<void>;
  unmatch(duoId: DuoId): void;

  // Conversation
  /** The chat opened (or the app reconnected): load the newest messages, or what's new. */
  openConversation(duoId: DuoId): Promise<void>;
  /** Everything loaded in this chat has been seen: tell the server (read receipts). */
  readConversation(duoId: DuoId): void;
  /** The student is typing (the other person sees "typing…"). */
  sendTyping(duoId: DuoId): void;
  /** A reaction during a screening, for the other person's screen. */
  reactToScreening(duoId: DuoId, emoji: MovieEmoji): void;
  /** The student stopped typing: the other person's dots go at once. */
  stopTyping(duoId: DuoId): void;
  /** Whether the other person is typing in this Duo right now. */
  isPartnerTyping(duoId: DuoId): boolean;
  sendMessage(duoId: DuoId, text: string): void;
  retryMessage(duoId: DuoId, messageId: string): void;
  /** New words for one of the viewer's own messages. */
  editMessage(duoId: DuoId, messageId: string, text: string): Promise<void>;
  /** Takes a message back for both; it stays as a tombstone with no words. */
  deleteMessage(duoId: DuoId, messageId: string): Promise<void>;
  /** Hides a message for the viewer only; the other person keeps theirs. */
  hideMessage(duoId: DuoId, messageId: string): Promise<void>;
  setStarter(duoId: DuoId, starter: ConversationStarter | null): void;
  reactToMessage(duoId: DuoId, messageId: string, emoji: MessageReactionEmoji): void;

  // Activities: the server's. Every run is as the viewer may see it (the other
  // person's answers only once revealed). Calls reject with the server's problem.
  /** The Duo's runs from the server (the Duo opened). */
  loadActivities(duoId: DuoId): Promise<void>;
  /** Starts an activity, or resumes the Duo's open run of it (the server picks the questions). */
  startActivity(duoId: DuoId, kind: ActivityKind): Promise<DuoActivityRun>;
  /** One run read again from the server, as the viewer sees it now. Starts nothing. */
  refreshActivity(duoId: DuoId, runId: string): Promise<DuoActivityRun>;
  /**
   * Seals one answer. `commandId` names it: retrying with the same id never
   * answers twice.
   */
  answerActivity(
    duoId: DuoId,
    runId: string,
    roundKey: string,
    answer: ActivityAnswer,
    commandId: string,
  ): Promise<DuoActivityRun>;
  /** Ends a game early (it won't count): the run as the server leaves it. */
  endActivity(duoId: DuoId, runId: string): Promise<DuoActivityRun>;
  /** Both answers, once both are in; completes the run and keeps its moment. */
  revealRun(duoId: DuoId, runId: string): Promise<DuoActivityRun>;
  savePlan(duoId: DuoId, runId: string): Promise<DuoActivityRun>;
  /** Another round of "What should we watch?" (the same one if both ask). */
  nextMovieRound(duoId: DuoId, runId: string, after: number): Promise<DuoActivityRun>;
  /** Settles on a film one of you picked. */
  chooseMovie(duoId: DuoId, runId: string, movieId: string): Promise<DuoActivityRun>;

  // Rooms: the server's. What's shared (invitations, the queue, reactions, the
  // film, play/pause/seek) reaches the other person live.
  /** Everything shared in a Duo's rooms, from the server (the Duo opened). */
  loadRooms(duoId: DuoId): Promise<void>;
  /** In a room (and in which game there, for a game: the other person sees which). */
  enterRoom(duoId: DuoId, room: DuoRoomId, activity?: ActivityKind | null): void;
  leaveRoom(duoId: DuoId, room: DuoRoomId): void;
  /** Play, pause, seek, select, next or clear, for both of you (shown here at once). */
  mediaCommand(duoId: DuoId, media: "music" | "movie", command: MediaCommand): void;
  addToQueue(duoId: DuoId, trackId: string): Promise<void>;
  /** Reacts to a song; the same emoji again takes it back. Both reacting keeps a moment. */
  reactToTrack(duoId: DuoId, trackId: string, emoji: MusicReactionEmoji): Promise<void>;
  /** "That scene…" for the film being watched; both reacting keeps a moment. */
  reactToScene(duoId: DuoId, movieId: string, reaction: SceneReactionKind): Promise<void>;
  /** This device's own choice. */
  setSubtitles(duoId: DuoId, on: boolean): void;

  // Invitations
  sendInvitation(duoId: DuoId, room: DuoRoomId, activity: ActivityKind | null): Promise<void>;
  respondToInvitation(duoId: DuoId, invitationId: string, accept: boolean): Promise<void>;
  /** The viewer has seen an invitation from the other person. */
  seeInvitation(duoId: DuoId, invitationId: string): void;

  flags: SocialFlags;
  setFlag(flag: keyof SocialFlags): void;
}

export const AppContext = createContext<AppContextValue | null>(null);
