// Composition root: the single place that decides which implementation backs each
// service. UI code imports these instances and depends only on the interfaces, so
// replacing a mock with a real provider is a one-line change here.
import type { ActivityService } from "./activities/ActivityService";
import { HttpActivityService } from "./activities/HttpActivityService";
import type { AuthService } from "./auth/AuthService";
import { HttpAuthService } from "./auth/HttpAuthService";
import type { CampusService } from "./campus/CampusService";
import { HttpCampusService } from "./campus/HttpCampusService";
import type { CampusGamesService } from "./games/CampusGamesService";
import { HttpCampusGamesService } from "./games/HttpCampusGamesService";
import type { ChatRequestService, ChatService } from "./chat/ChatService";
import { HttpChatRequestService } from "./chat/HttpChatRequestService";
import { HttpChatService } from "./chat/HttpChatService";
import type { DiscoveryService } from "./discovery/DiscoveryService";
import { HttpDiscoveryService } from "./discovery/HttpDiscoveryService";
import type { DuoSync } from "./duo/DuoSync";
import type { DuoService } from "./duos/DuoService";
import type { EngagementService } from "./engagement/EngagementService";
import { HttpEngagementService } from "./engagement/HttpEngagementService";
import { HttpDuoService } from "./duos/HttpDuoService";
import { SocketDuoSync } from "./duo/SocketDuoSync";
import { HttpLikesService } from "./likes/HttpLikesService";
import type { LikesService } from "./likes/LikesService";
import { HttpListenService } from "./listen/HttpListenService";
import type { ListenService } from "./listen/ListenService";
import { HttpIdCheckService } from "./idcheck/HttpIdCheckService";
import type { IdCheckService } from "./idcheck/IdCheckService";
import { HttpLivenessService } from "./liveness/HttpLivenessService";
import { HttpMediaService } from "./media/HttpMediaService";
import type { MediaService } from "./media/MediaService";
import type { LivenessService } from "./liveness/LivenessService";
import { DemoMovieService } from "./movie/DemoMovieService";
import type { MovieService } from "./movie/MovieService";
import { DemoMusicService } from "./music/DemoMusicService";
import type { MusicService } from "./music/MusicService";
import { HttpNotificationService } from "./notifications/HttpNotificationService";
import type { NotificationService } from "./notifications/NotificationService";
import { HttpPaymentService } from "./payments/HttpPaymentService";
import type { PaymentService } from "./payments/PaymentService";
import { HttpOtpService } from "./otp/HttpOtpService";
import type { OtpService } from "./otp/OtpService";
import { HttpProfileService } from "./profiles/HttpProfileService";
import { HttpRoomsService } from "./rooms/HttpRoomsService";
import type { RoomsService } from "./rooms/RoomsService";
import { RealtimeClient } from "./realtime/RealtimeClient";
import { HttpSettingsService } from "./settings/HttpSettingsService";
import type { SettingsService } from "./settings/SettingsService";
import type { ProfileService } from "./profiles/ProfileService";
import { HttpUsernameService } from "./username/HttpUsernameService";
import type { UsernameService } from "./username/UsernameService";

export const authService: AuthService = new HttpAuthService();
export const otpService: OtpService = new HttpOtpService();
export const livenessService: LivenessService = new HttpLivenessService();
/** The college ID or library card an operator checks (server). */
export const idCheckService: IdCheckService = new HttpIdCheckService();
/** Discover, people who like you, blocks and reports (server). */
export const discoveryService: DiscoveryService = new HttpDiscoveryService();
/** Likes, the quota and matches (server). */
export const likesService: LikesService = new HttpLikesService();
/** Invites and the daily check-in with its streak (server). */
export const engagementService: EngagementService = new HttpEngagementService();
/** The Duo each match opens: membership, seen, mute and reports (server). */
export const duoService: DuoService = new HttpDuoService();
/** The conversation inside a Duo (server). */
export const chatService: ChatService = new HttpChatService();
export const chatRequestService: ChatRequestService = new HttpChatRequestService();
/** Duo activities: runs, sealed answers and reveals (server). */
export const activityService: ActivityService = new HttpActivityService();
/** A Duo's rooms: invitations, the shared queue, reactions and playback (server). */
export const roomsService: RoomsService = new HttpRoomsService();
/** What happened while the student was away, and the unread count (server). */
export const notificationService: NotificationService = new HttpNotificationService();
/** Buying Crush+, and the plan the server says the student holds. */
export const paymentService: PaymentService = new HttpPaymentService();
/** The settings the server keeps (read receipts). */
export const settingsService: SettingsService = new HttpSettingsService();
/** The student's own profile and onboarding (server). */
export const profileService: ProfileService = new HttpProfileService();
export const usernameService: UsernameService = new HttpUsernameService();
/** The live connection a signed-in app keeps (presence, matches, ended Duos). */
export const realtime = new RealtimeClient();
/** Events between the two people in a Duo: this tab's own, and the other person's (server). */
export const duoSync: DuoSync = new SocketDuoSync(realtime);
/** The demo catalogue's players: sound and pictures made on this device, from the
 * same catalogue the server serves; what plays, and when, is the Duo's (roomsService). */
export const musicService: MusicService = new DemoMusicService();
export const movieService: MovieService = new DemoMovieService();
/** Photo uploads and the profile's photos (server and object storage). */
export const mediaService: MediaService = new HttpMediaService();

/** The Campus feed (day-long photo posts) and the quick games played from it (server). */
export const campusService: CampusService = new HttpCampusService();

/** Campus Games multiplayer lobby, rooms, invitations, stats, and leaderboards (server). */
export const campusGamesService: CampusGamesService = new HttpCampusGamesService();

/** Music solo search/playback + synchronized Listen Together rooms (server + Epidemic Sound). */
export const listenService: ListenService = new HttpListenService();

export type {
  ListenCommandInput,
  ListenParticipant,
  ListenPlayback,
  ListenRoom,
  ListenSearchResult,
  ListenService,
  ListenTrack,
  ListenTrackStream,
} from "./listen/ListenService";

export type {
  CampusGamesService,
  CampusGameType,
  ChessState,
  FriendOnlineDto,
  GameInviteDto,
  GamePlayerDto,
  GameRoomDto,
  GamesLobbyDto,
  GameStatsDto,
  LeaderboardEntryDto,
  LudoPlayerState,
  LudoState,
  OpenRoomSummaryDto,
  PlayerGameProfileDto,
  QuizState,
  RecentMatchDto,
  RoomVisibility,
  WordBattleState,
} from "./games/CampusGamesService";

export type {
  CampusFeedPage,
  CampusGame,
  CampusPerson,
  CampusPost,
  CampusReportReason,
  GameInvite,
  GameRound,
  IncomingInvite,
  MusicTrack,
  PostMusic,
} from "./campus/CampusService";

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
export type { MovieEmoji, RealtimeStatus, ServerEvent } from "./realtime/RealtimeClient";
export type { OnboardingProgress, OwnProfile, ProfileChanges } from "./profiles/ProfileService";
export type { AppNotification, NotificationKind } from "./notifications/NotificationService";
export type {
  Checkout,
  FailureCode,
  OrderState,
  OrderStatus,
  PaymentRecord,
  RefundBecause,
  Subscription,
  SwapPack,
} from "./payments/PaymentService";
export type { OtpChallenge } from "./otp/OtpService";
export type { LivenessOutcome, LivenessSession } from "./liveness/LivenessService";
export type { ChatRequest } from "./chat/ChatService";
export type { PostViewers } from "./campus/CampusService";
