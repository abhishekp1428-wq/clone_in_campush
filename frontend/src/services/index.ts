// Composition root: the single place that decides which implementation backs each
// service. UI code imports these instances and depends only on the interfaces, so
// replacing a mock with a real provider is a one-line change here.
import { COLLEGE_EMAIL_DOMAIN } from "@/config/campus";
import { PROFILES } from "@/data/profiles";
import { CONFESSION_AUTHORS } from "@/data/confessions";
import type { AuthService } from "./auth/AuthService";
import { LocalAuthService } from "./auth/LocalAuthService";
import type { CollegeVerificationService } from "./college/CollegeVerificationService";
import { DomainCollegeVerificationService } from "./college/DomainCollegeVerificationService";
import type { ConfessionService } from "./confessions/ConfessionService";
import { LocalConfessionService } from "./confessions/LocalConfessionService";
import type { DuoPartnerService } from "./duo/DuoPartnerService";
import type { DuoSync } from "./duo/DuoSync";
import { LocalDuoSync } from "./duo/LocalDuoSync";
import { MockDuoPartnerService } from "./duo/MockDuoPartnerService";
import type { GoogleAuthService } from "./google/GoogleAuthService";
import { MockGoogleAuthService } from "./google/MockGoogleAuthService";
import type { LivenessService } from "./liveness/LivenessService";
import { MockLivenessService } from "./liveness/MockLivenessService";
import { MockMovieService } from "./movie/MockMovieService";
import type { MovieService } from "./movie/MovieService";
import { MockMusicService } from "./music/MockMusicService";
import type { MusicService } from "./music/MusicService";
import type { OtpService } from "./otp/OtpService";
import { MockOtpService } from "./otp/MockOtpService";
import { LocalPhotoStore } from "./photos/LocalPhotoStore";
import type { PhotoStore } from "./photos/PhotoStore";
import type { ProfileRepository } from "./profiles/ProfileRepository";
import { LocalProfileRepository } from "./profiles/LocalProfileRepository";
import { LocalUsernameService } from "./username/LocalUsernameService";
import type { UsernameService } from "./username/UsernameService";

export const authService: AuthService = new LocalAuthService();
export const otpService: OtpService = new MockOtpService();
export const livenessService: LivenessService = new MockLivenessService();
export const googleAuthService: GoogleAuthService = new MockGoogleAuthService();
export const collegeVerificationService: CollegeVerificationService =
  new DomainCollegeVerificationService(COLLEGE_EMAIL_DOMAIN);
export const profileRepository: ProfileRepository = new LocalProfileRepository(
  PROFILES,
);
/** The handles already in use are the bundled students' and the confessions wall's. */
export const usernameService: UsernameService = new LocalUsernameService([
  ...PROFILES.map((profile) => profile.username),
  ...CONFESSION_AUTHORS,
]);
export const duoPartnerService: DuoPartnerService = new MockDuoPartnerService();
/** The real-time channel between the two people in a Duo (local only for now). */
export const duoSync: DuoSync = new LocalDuoSync();
export const musicService: MusicService = new MockMusicService();
export const movieService: MovieService = new MockMovieService();
export const photoStore: PhotoStore = new LocalPhotoStore();

const localConfessions = new LocalConfessionService();
/** The campus confessions wall (this device's side of it, for now). */
export const confessionService: ConfessionService = localConfessions;
/** "Reset demo" also forgets this device's confessions, loves and reports. */
export const resetConfessionsDemo = (): void => localConfessions.reset();

export type { ConfessionReportReason } from "./confessions/ConfessionService";

export type { GoogleSignInSession } from "./google/GoogleAuthService";
export type { LivenessChallenge, LivenessStep } from "./liveness/LivenessService";
