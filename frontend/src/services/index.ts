// Composition root: the single place that decides which implementation backs each
// service. UI code imports these instances and depends only on the interfaces, so
// replacing a mock with a real provider is a one-line change here.
import type { ActivityService } from "./activities/ActivityService";
import { HttpActivityService } from "./activities/HttpActivityService";
import type { AuthService } from "./auth/AuthService";
import { HttpAuthService } from "./auth/HttpAuthService";
import type { ChatService } from "./chat/ChatService";
import { HttpChatService } from "./chat/HttpChatService";
import type { ConfessionService } from "./confessions/ConfessionService";
import type { DiscoveryService } from "./discovery/DiscoveryService";
import { HttpDiscoveryService } from "./discovery/HttpDiscoveryService";
import { LocalConfessionService } from "./confessions/LocalConfessionService";
import type { DuoSync } from "./duo/DuoSync";
import type { DuoService } from "./duos/DuoService";
import { HttpDuoService } from "./duos/HttpDuoService";
import { SocketDuoSync } from "./duo/SocketDuoSync";
import { HttpLikesService } from "./likes/HttpLikesService";
import type { LikesService } from "./likes/LikesService";
import { HttpLivenessService } from "./liveness/HttpLivenessService";
import { HttpMediaService } from "./media/HttpMediaService";
import type { MediaService } from "./media/MediaService";
import type { LivenessService } from "./liveness/LivenessService";
import { MockMovieService } from "./movie/MockMovieService";
import type { MovieService } from "./movie/MovieService";
import { MockMusicService } from "./music/MockMusicService";
import type { MusicService } from "./music/MusicService";
import { HttpOtpService } from "./otp/HttpOtpService";
import type { OtpService } from "./otp/OtpService";
import { HttpProfileService } from "./profiles/HttpProfileService";
import { RealtimeClient } from "./realtime/RealtimeClient";
import { HttpSettingsService } from "./settings/HttpSettingsService";
import type { SettingsService } from "./settings/SettingsService";
import type { ProfileService } from "./profiles/ProfileService";
import { HttpUsernameService } from "./username/HttpUsernameService";
import type { UsernameService } from "./username/UsernameService";

export const authService: AuthService = new HttpAuthService();
export const otpService: OtpService = new HttpOtpService();
export const livenessService: LivenessService = new HttpLivenessService();
/** Discover, people who like you, blocks and reports (server). */
export const discoveryService: DiscoveryService = new HttpDiscoveryService();
/** Likes, the quota and matches (server). */
export const likesService: LikesService = new HttpLikesService();
/** The Duo each match opens: membership, seen, mute and reports (server). */
export const duoService: DuoService = new HttpDuoService();
/** The conversation inside a Duo (server). */
export const chatService: ChatService = new HttpChatService();
/** Duo activities: runs, sealed answers and reveals (server). */
export const activityService: ActivityService = new HttpActivityService();
/** The settings the server keeps (read receipts). */
export const settingsService: SettingsService = new HttpSettingsService();
/** The student's own profile and onboarding (server). */
export const profileService: ProfileService = new HttpProfileService();
export const usernameService: UsernameService = new HttpUsernameService();
/** The live connection a signed-in app keeps (presence, matches, ended Duos). */
export const realtime = new RealtimeClient();
/** Events between the two people in a Duo: this tab's own, and the other person's (server). */
export const duoSync: DuoSync = new SocketDuoSync(realtime);
export const musicService: MusicService = new MockMusicService();
export const movieService: MovieService = new MockMovieService();
/** Photo uploads and the profile's photos (server and object storage). */
export const mediaService: MediaService = new HttpMediaService();

const localConfessions = new LocalConfessionService();
/** The campus confessions wall (this device's side of it, for now). */
export const confessionService: ConfessionService = localConfessions;
/** "Reset demo" also forgets this device's confessions, loves and reports. */
export const resetConfessionsDemo = (): void => localConfessions.reset();

export type { ConfessionReportReason } from "./confessions/ConfessionService";

export type { CollegeSummary, MemberUser, SessionUser, SignInResult } from "./auth/AuthService";
export type {
  BlockedProfile,
  DeckEmptyReason,
  DiscoveryCard,
  FeedPage,
  ReportReason,
} from "./discovery/DiscoveryService";
export { profileCache } from "./discovery/profileCache";
export type { LikeOutcome, LikeResult, ServerMatch } from "./likes/LikesService";
export type { DuoMemberState, DuoSnapshot } from "./duos/DuoService";
export type { RealtimeStatus, ServerEvent } from "./realtime/RealtimeClient";
export type { OnboardingProgress, OwnProfile, ProfileChanges } from "./profiles/ProfileService";
export type { OtpChallenge } from "./otp/OtpService";
export type { LivenessOutcome, LivenessSession } from "./liveness/LivenessService";
