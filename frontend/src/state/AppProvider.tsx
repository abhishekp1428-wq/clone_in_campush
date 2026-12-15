import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { DEFAULT_PREFERENCES } from "@/config/discovery";
import { loadDecks } from "@/data/decks";
import { whenIdle } from "@/lib/idle";
import { presenceFromEvent, UNKNOWN_PRESENCE } from "@/lib/duo";
import { userProfileFrom } from "@/lib/onboarding";
import {
  activityService,
  authService,
  chatService,
  discoveryService,
  duoService,
  duoSync,
  engagementService,
  likesService,
  mediaService,
  profileCache,
  profileService,
  realtime,
  roomsService,
  settingsService,
  type MovieEmoji,
  type RealtimeStatus,
  type OwnProfile,
  type ProfileChanges,
  type ServerMatch,
} from "@/services";
import { describeError, isApiError, onUnauthorized } from "@/services/api";
import { toast } from "@/components/ui/use-toast";
import { indiaDay, readStored, writeStored } from "@/lib/checkIn";
import { chatLock } from "@/state/chatLock";
import { runOf } from "@/services/activities/HttpActivityService";
import type { LikeSource } from "@/services/likes/LikesService";
import {
  toInvitation,
  toPlayback,
  toQueueItem,
  toSceneReactions,
  toTrackReactions,
} from "@/services/rooms/HttpRoomsService";
import { wholeMs, type MediaCommand } from "@/services/rooms/RoomsService";
import { toMessage } from "@/services/chat/HttpChatService";
import {
  fullyVerified, isMember,
  type MemberUser,
  type SessionUser,
  type SignInResult,
} from "@/services/auth/AuthService";
import { forgetNotifications } from "@/hooks/useNotifications";
import { forgetGoogleSelection } from "@/services/google/googleIdentity";
import {
  finishedStudentHere,
  rememberFinishedStudent,
  removeAllStudentData,
  removeRetiredStorage,
} from "@/services/storage";
import type {
  ActivityAnswer,
  ActivityKind,
  AppSettings,
  ConversationStarter,
  DiscoveryPreferences,
  DiscoveryProfile,
  Duo,
  DuoActivityRun,
  DuoEvent,
  DuoId,
  DuoPresence,
  DuoRoomId,
  Message,
  MessageReactionEmoji,
  MusicReactionEmoji,
  SceneReactionKind,
  LikeQuota,
  ProfileId,
  ProfilePhoto,
} from "@/types";
import { AppContext, type AppContextValue, type SessionState } from "./app-context";
import { finishedSince } from "./duo/activities";
import * as rooms from "./duo/rooms";
import {
  initialAppState,
  loadAppState,
  saveAppState,
  type PersistedAppState,
} from "./persistence";
import {
  applyBlock,
  applyMarkMomentsSeen,
  applyMarkSeen,
  applyAfterDark,
  applyNaming,
  applyMute,
  applySetStarter,
  applyUnmatch,
  withServerDuo,
  findDuo,
  momentEvents,
  resetSocialState,
  updateDuo,
  updateDuoWith,
  withActivityRun,
  withActivityRuns,
  withConversation,
  withMessageReaction,
  withMessageStatus,
  withoutMessage,
  withPartnerDelivered,
  withPartnerRead,
  withPendingMessage,
  withSavedPlan,
  withServerGames,
  withServerMessages,
  withSharedMoments,
  withUnreadFromThem,
  withViewerRead,
  type SocialFlags,
  type SocialState,
} from "./social";

/** How often the time-based words on screen are refreshed (an invitation's age…). */
const CLOCK_MS = 60_000;
/** Longest a save may wait for idle time. */
const SAVE_WITHIN_MS = 400;
/** "Seen" reaches the server at most this often per Duo (the device shows it at once). */
const SEEN_SYNC_MS = 4_000;
/** "typing…" stays up this long after the other person last typed. */
// Longer than the 3 s between "typing" signals, and no longer: it only matters when
// the "stopped" signal never comes, because the other phone lost its connection.
const PARTNER_TYPING_MS = 4_500;
// After "stopped", a moment for the message itself to take the dots' place.
const TYPING_STOP_GRACE_MS = 350;

function duoProfile(state: SocialState, duoId: DuoId): DiscoveryProfile | undefined {
  const duo = findDuo(state, duoId);
  return duo ? profileCache.get(duo.profileId) : undefined;
}

/** The Duo ended (410 `duo_ended`), not some other thing that's gone (an expired invitation). */
const duoHasEnded = (error: unknown): boolean =>
  isApiError(error) && error.status === 410 && error.code === "duo_ended";

/** The signed URLs of photos last an hour; the profile is re-read well within that. */
const PROFILE_REFRESH_MS = 20 * 60 * 1000;
const NO_PHOTOS: readonly ProfilePhoto[] = [];

/**
 * Global app state: the session, the signed-in student, their plan and
 * settings, and the social state (discovery decisions, like quota and Duos).
 *
 * Who is signed in comes only from the server (GET /v1/auth/session at start-up,
 * and the result of each sign-in); any 401 from the API signs the student out
 * here. The student's profile and photos are the server's (GET /v1/profile/me);
 * until later phases move it too, their social state is kept in localStorage
 * under their server user id, so it is only ever loaded for that student. Social transitions live in
 * social.ts and state/duo/ as pure functions; this provider publishes every Duo
 * event on DuoSync. Nothing here acts for the other person in a Duo: their side
 * comes from the server.
 */
export function AppProvider({ children }: { children: ReactNode }) {
  // Nothing is known until the server answers; signed-out state is never saved.
  const [initial] = useState(() => initialAppState());
  const [session, setSession] = useState<SessionState>({ status: "loading" });
  const [sessionAttempt, setSessionAttempt] = useState(0);
  const owner = session.status === "signedIn" ? session.user.id : null;
  const sessionRef = useRef(session);
  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  // The server's copy of the student's profile; null until onboarding is done.
  const [ownProfile, setOwnProfile] = useState<OwnProfile | null>(null);
  const profilePhotos: readonly ProfilePhoto[] = ownProfile?.photos ?? NO_PHOTOS;
  const [settings, setSettings] = useState(initial.settings);
  useEffect(() => {
    document.documentElement.dataset.appearance = settings.appearance;
  }, [settings.appearance]);
  // Discover's "Show me" and filters are the server's (the deck applies them there).
  const [preferences, setPreferences] = useState<DiscoveryPreferences>(DEFAULT_PREFERENCES);
  // Likes this period and the plan are the server's (GET /v1/me/like-quota).
  const [likeQuota, setLikeQuota] = useState<LikeQuota | null>(null);
  const plan = likeQuota?.planId ?? null;
  // Duos whose "seen" is waiting to reach the server (see syncSeen).
  const seenTimers = useRef(new Map<DuoId, number>());
  // The live connection's state, and where the other person in each Duo is (the server's).
  const [realtimeStatus, setRealtimeStatus] = useState<RealtimeStatus>(realtime.status);
  const [presence, setPresence] = useState<Readonly<Record<DuoId, DuoPresence>>>({});

  // Social state is read synchronously by actions (a like needs to know at once
  // whether it matched), so it lives in a ref mirrored into React state.
  const [social, setSocial] = useState(initial.social);
  const socialRef = useRef(social);
  const accountEmail = session.status === "signedIn" ? session.user.email : null;
  const onboardingComplete = ownProfile !== null;
  const currentUser = useMemo(
    () =>
      ownProfile
        ? { ...userProfileFrom(ownProfile), email: accountEmail ?? undefined }
        : null,
    [ownProfile, accountEmail],
  );
  const viewerRef = useRef(currentUser);
  useEffect(() => {
    viewerRef.current = currentUser;
  }, [currentUser]);
  // Read inside `deliver`, which is memoised: the plan at the moment a message
  // is refused is what tells the chat screen when that refusal has expired.
  const likeQuotaRef = useRef(likeQuota);
  useEffect(() => {
    likeQuotaRef.current = likeQuota;
  }, [likeQuota]);

  /** Applies a new social state and publishes what happened (plus any new moments). */
  const commit = useCallback((next: SocialState, events: readonly DuoEvent[] = []) => {
    const prev = socialRef.current;
    if (next !== prev) {
      socialRef.current = next;
      setSocial(next);
    }
    for (const event of [...events, ...momentEvents(prev, next)]) duoSync.publish(event);
  }, []);

  // Persist in idle time rather than right after each change: a synchronous
  // localStorage write as a swipe's next card starts moving costs frames.
  // Anything pending is flushed when the page is hidden or closed, and before
  // the signed-in student changes.
  const pendingSave = useRef<{ owner: string; state: PersistedAppState } | null>(null);
  const flushSave = useCallback(() => {
    const pending = pendingSave.current;
    if (!pending) return;
    saveAppState(pending.owner, pending.state);
    pendingSave.current = null;
  }, []);

  useEffect(() => {
    if (owner === null) {
      pendingSave.current = null;
      return;
    }
    pendingSave.current = {
      owner,
      state: { settings, social },
    };
    const cancel = whenIdle(flushSave, SAVE_WITHIN_MS);
    return cancel;
  }, [owner, settings, social, flushSave]);

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") flushSave();
    };
    window.addEventListener("pagehide", flushSave);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      flushSave();
      window.removeEventListener("pagehide", flushSave);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [flushSave]);

  // A minute clock for words that depend on the time ("an hour ago"…).
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), CLOCK_MS);
    return () => window.clearInterval(timer);
  }, []);

  // ------------------------------------------------------------ session

  /** Swaps in a whole social state (a restored account) without replaying its events. */
  const replaceSocial = useCallback((next: SocialState) => {
    socialRef.current = next;
    setSocial(next);
  }, []);

  /**
   * Makes `user` (or nobody) the signed-in student, with their server profile,
   * and loads what they had on this device. The previous student's unsaved
   * changes are written first.
   */
  const enterSession = useCallback(
    (user: MemberUser | null, profile: OwnProfile | null): PersistedAppState => {
      flushSave();
      const state = user ? loadAppState(user.id) : initialAppState();
      rememberFinishedStudent(profile !== null);
      setOwnProfile(profile);
      setPreferences(DEFAULT_PREFERENCES);
      if (!user) {
        profileCache.clear();
        forgetNotifications();
      }
      setSettings(state.settings);
      setLikeQuota(null);
      for (const timer of seenTimers.current.values()) window.clearTimeout(timer);
      seenTimers.current.clear();
      replaceSocial(state.social);
      setSession(user ? { status: "signedIn", user } : { status: "signedOut" });
      return state;
    },
    [flushSave, replaceSocial],
  );

  /**
   * Who may use the app, and with which profile.
   *
   * Only a student whose campus the server knows gets a session. Every address
   * that can sign in belongs to one, so this is a session that predates campus
   * verification, or one whose campus has since closed: signing out and in
   * again is what settles it, and it is the only thing they can do. A student
   * who has passed the live check has their profile fetched (null before
   * onboarding). Rejects if the profile can't be fetched.
   *
   * `early` is a read of the profile that was started with the session's, because
   * the same cookie covers both: when it arrived it is the profile, and when it
   * didn't (none was started, nobody is signed in, or the read failed) the profile
   * is read now.
   */
  const admit = useCallback(
    async (
      user: SessionUser | null,
      signal?: AbortSignal,
      early?: Promise<OwnProfile | null | undefined>,
    ): Promise<boolean | null> => {
      if (user && !isMember(user)) {
        authService.logOut().catch(() => undefined);
        enterSession(null, null);
        return null;
      }
      const profile =
        user && fullyVerified(user) && user.profileComplete
          ? ((await early) ?? (await profileService.getOwnProfile()))
          : null;
      if (signal?.aborted) return null;
      enterSession(user, profile);
      return profile !== null;
    },
    [enterSession],
  );

  // Start-up: ask the server who, if anyone, is signed in on this browser.
  useEffect(() => {
    removeRetiredStorage();
    const controller = new AbortController();
    // A returning student's profile is asked for while the server says who they are,
    // instead of after it. Only when the last session on this phone was a finished
    // student's: for a first visit, a sign-up still under way or someone who logged out,
    // the answer would be a 401, 403 or 404, and the browser prints each of those to the
    // console. A read that fails here is dropped.
    const early = finishedStudentHere()
      ? profileService.getOwnProfile().catch(() => undefined)
      : undefined;
    authService
      .currentSession(controller.signal)
      .then((user) => admit(user, controller.signal, early))
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setSession({ status: "unavailable", message: describeError(error) });
        }
      });
    return () => controller.abort();
  }, [sessionAttempt, admit]);

  // The server ended the session (expired, revoked, logged out elsewhere).
  useEffect(
    () =>
      onUnauthorized(() => {
        if (sessionRef.current.status === "signedIn") enterSession(null, null);
      }),
    [enterSession],
  );

  const completeHumanVerification = useCallback(() => {
    setSession((current) =>
      current.status === "signedIn"
        ? { status: "signedIn", user: { ...current.user, humanVerified: true } }
        : current,
    );
  }, []);

  const completeIdVerification = useCallback(() => {
    setSession((current) =>
      current.status === "signedIn"
        ? { status: "signedIn", user: { ...current.user, idVerified: true } }
        : current,
    );
  }, []);

  const retrySession = useCallback(() => {
    setSession({ status: "loading" });
    setSessionAttempt((attempt) => attempt + 1);
  }, []);

  const completeSignIn = useCallback(
    async (result: SignInResult) => {
      try {
        const finished = await admit(result.user);
        return finished === null ? null : { onboardingComplete: finished };
      } catch (error) {
        // Signed in, but the profile didn't load: the guarded screens offer a retry.
        setSession({ status: "unavailable", message: describeError(error) });
        return null;
      }
    },
    [admit],
  );

  const completeOnboarding = useCallback((profile: OwnProfile) => setOwnProfile(profile), []);

  // Photo URLs are signed and expire (an hour at most): re-read the profile well
  // before then, and when the app comes back to the foreground after a while.
  const profileReadAt = useRef(0);
  useEffect(() => {
    if (ownProfile) profileReadAt.current = Date.now();
  }, [ownProfile]);
  const profileLoaded = ownProfile !== null;
  useEffect(() => {
    if (!profileLoaded) return;
    const refresh = () => {
      if (Date.now() - profileReadAt.current < PROFILE_REFRESH_MS) return;
      profileReadAt.current = Date.now();
      profileService
        .getOwnProfile()
        .then((fresh) => {
          if (fresh && sessionRef.current.status === "signedIn") setOwnProfile(fresh);
        })
        .catch(() => undefined); // the next refresh tries again
    };
    const timer = window.setInterval(refresh, PROFILE_REFRESH_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [profileLoaded]);

  const saveProfilePhotos = useCallback(async (ids: readonly string[]) => {
    await mediaService.setProfilePhotos(ids);
    // The photos changed the profile (its completeness, its main photo): read it back.
    const fresh = await profileService.getOwnProfile();
    if (fresh) setOwnProfile(fresh);
  }, []);

  const saveProfile = useCallback(
    async (changes: ProfileChanges) => {
      if (!ownProfile) throw new Error("There's no profile to edit yet.");
      try {
        setOwnProfile(await profileService.updateOwnProfile(ownProfile.version, changes));
      } catch (error) {
        // Edited elsewhere meanwhile: show the newest version, then let the student redo it.
        if (isApiError(error) && error.code === "profile_version_conflict") {
          const fresh = await profileService.getOwnProfile();
          if (fresh) setOwnProfile(fresh);
        }
        throw error;
      }
    },
    [ownProfile],
  );

  /** Ends the session on the server; this student's saved state stays on the device for them. */
  const logOut = useCallback(async () => {
    await authService.logOut();
    forgetGoogleSelection();
    enterSession(null, null);
  }, [enterSession]);

  const settingsRef = useRef(settings);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  /** Read receipts and notifications are the server's: they decide what it tells
   *  this student and others. Appearance and the rest stay on the device. */
  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    const before = settingsRef.current;
    setSettings((current) => ({ ...current, ...patch }));
    if (patch.readReceipts !== undefined && patch.readReceipts !== before.readReceipts) {
      settingsService.update({ readReceipts: patch.readReceipts }).catch(() => {
        setSettings((current) => ({ ...current, readReceipts: before.readReceipts }));
      });
    }
    if (patch.notifications !== undefined && patch.notifications !== before.notifications) {
      settingsService.update({ notifications: patch.notifications }).catch(() => {
        setSettings((current) => ({ ...current, notifications: before.notifications }));
      });
    }
  }, []);


  /** Developer tool: signs out and erases every student's data on this device. */
  const clearThisDevice = useCallback(async () => {
    await authService.logOut();
    forgetGoogleSelection();
    pendingSave.current = null;
    removeAllStudentData();
    enterSession(null, null);
  }, [enterSession]);

  /** Deletes the account; then this device forgets the student entirely. */
  const deleteAccount = useCallback(
    async (confirm: string) => {
      await authService.deleteAccount(confirm);
      forgetGoogleSelection();
      pendingSave.current = null;
      removeAllStudentData();
      enterSession(null, null);
    },
    [enterSession],
  );

  const clearDeviceDuos = useCallback(() => {
    commit(resetSocialState(socialRef.current));
  }, [commit]);

  // ----------------------------------------------------------- discovery

  // Read receipts are the server's: take its word once signed in with a profile.
  useEffect(() => {
    if (!profileLoaded) return;
    let cancelled = false;
    settingsService.get().then(
      (saved) => {
        if (!cancelled) {
          setSettings((current) => ({
            ...current,
            readReceipts: saved.readReceipts,
            notifications: saved.notifications,
          }));
        }
      },
      () => undefined, // the switch shows what this device last knew
    );
    return () => {
      cancelled = true;
    };
  }, [profileLoaded, owner]);

  // The saved preferences, once the student has a profile (Discover needs one).
  useEffect(() => {
    if (!profileLoaded) return;
    let cancelled = false;
    discoveryService.getPreferences().then(
      (saved) => {
        if (!cancelled) setPreferences(saved);
      },
      () => undefined, // the filter sheet shows the defaults; saving sends a full set anyway
    );
    return () => {
      cancelled = true;
    };
  }, [profileLoaded, owner]);

  const preferencesRef = useRef(preferences);
  useEffect(() => {
    preferencesRef.current = preferences;
  }, [preferences]);

  const updatePreferences = useCallback(async (patch: Partial<DiscoveryPreferences>) => {
    const saved = await discoveryService.savePreferences({ ...preferencesRef.current, ...patch });
    preferencesRef.current = saved;
    setPreferences(saved);
  }, []);

  // The quota, once the student has a profile (Discover needs one), and again
  // when the period ends (the server refills it; the device's clock plays no part).
  const [quotaAttempt, setQuotaAttempt] = useState(0);
  useEffect(() => {
    if (!profileLoaded) return;
    let cancelled = false;
    let retry: number | undefined;
    likesService.quota().then(
      (quota) => {
        if (!cancelled) setLikeQuota(quota);
      },
      () => {
        // Discover still works (the server decides every like); ask again shortly.
        if (!cancelled) retry = window.setTimeout(() => setQuotaAttempt((n) => n + 1), 15_000);
      },
    );
    return () => {
      cancelled = true;
      window.clearTimeout(retry);
    };
  }, [profileLoaded, owner, quotaAttempt]);
  /** Re-reads the quota from the server (after a plan was bought or cancelled). */
  const refreshQuota = useCallback(() => setQuotaAttempt((n) => n + 1), []);

  // The daily check-in: keeps the streak, and tells Discover the student is
  // around. Once per India day per device is plenty; the server counts the days.
  useEffect(() => {
    if (!profileLoaded || !owner) return;
    let cancelled = false;
    const key = `cc:check-in:${owner}`;
    const checkIn = () => {
      const day = indiaDay(Date.now());
      if (readStored(key) === day) return;
      engagementService.checkIn().then(
        (result) => {
          if (cancelled) return;
          writeStored(key, day);
          if (result.rewarded) {
            toast({
              title: "+1 bonus swap",
              description: `${result.streakDays} days in a row. Bonus swaps never expire.`,
            });
            setQuotaAttempt((n) => n + 1);
          }
        },
        () => undefined, // tried again when the app next comes back
      );
    };
    checkIn();
    const onVisible = () => {
      if (document.visibilityState === "visible") checkIn();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [profileLoaded, owner]);

  const periodEnd = likeQuota?.periodEnd ?? null;
  useEffect(() => {
    if (periodEnd === null) return;
    const wait = Math.min(Math.max(periodEnd - Date.now() + 1_000, 1_000), 86_400_000);
    const timer = window.setTimeout(() => setQuotaAttempt((n) => n + 1), wait);
    return () => window.clearTimeout(timer);
  }, [periodEnd]);

  // Duos whose other person deleted their account (held, hidden, for 30 days).
  const [deletedPartnerDuos, setDeletedPartnerDuos] = useState<ReadonlySet<DuoId>>(
    () => new Set(),
  );

  // Duos with a finished run whose words waited for the other person's name
  // (their profile wasn't known when the run arrived).
  const unworded = useRef(new Set<DuoId>());

  /** Their profile is known now: words what waited for it, from the runs already here. */
  const wordWaiting = useCallback((state: SocialState): SocialState => {
    let next = state;
    for (const duoId of [...unworded.current]) {
      const duo = findDuo(next, duoId);
      const name = duo ? profileCache.get(duo.profileId)?.name : undefined;
      if (!duo || !name) continue;
      unworded.current.delete(duoId);
      next = withActivityRuns(next, duoId, duo.runs, name);
    }
    return next;
  }, []);

  /**
   * The server's Duos are this device's: each has its Duo here (under the server's
   * id, with the student's seen and mute state), and Duos the server no longer has
   * open end here.
   */
  const refreshMatches = useCallback(async () => {
    const asked = Date.now();
    const current = new Set<DuoId>();
    const gone = new Set<DuoId>();
    // Each page is on screen as it arrives, so a long list doesn't make the first
    // Duos wait for the last page.
    const take = (page: readonly ServerMatch[]) => {
      let state = socialRef.current;
      const deleted = new Set<DuoId>();
      for (const match of page) {
        if (match.card) profileCache.remember(match.card.profile);
        // Their account is deleted and held 30 days: the Duo stays, shown as a
        // deleted account, and comes back as it was if they return.
        if (match.partnerDeleted) {
          gone.add(match.matchId);
          deleted.add(match.matchId);
        }
        current.add(match.matchId);
        state = withServerDuo(state, {
          duoId: match.matchId,
          profileId: match.partnerProfileId as ProfileId,
          createdAt: match.createdAt,
          me: match.me,
          activity: match.activity,
        });
        state = withConversation(state, match.matchId, match.conversation);
      }
      if (deleted.size > 0) setDeletedPartnerDuos((before) => new Set([...before, ...deleted]));
      commit(wordWaiting(state));
    };
    await likesService.matches(take);
    // Only now, with every page read, is a Duo missing from the list: one on a later
    // page isn't, and the server's list is the last word on who is still matched.
    let state = socialRef.current;
    const now = Date.now();
    for (const duo of state.duos) {
      // A Duo made while the list was on its way (a like that just matched) isn't in it yet.
      if (duo.status === "active" && duo.createdAt < asked && !current.has(duo.id)) {
        state = applyUnmatch(state, duo.id, now);
      }
    }
    setDeletedPartnerDuos(gone);
    commit(state);
  }, [commit, wordWaiting]);
  useEffect(() => {
    if (profileLoaded) refreshMatches().catch(() => undefined);
  }, [profileLoaded, owner, refreshMatches]);

  const likeProfile = useCallback(
    async (profile: DiscoveryProfile, options?: { source?: LikeSource }) => {
      const result = await likesService.like(profile.id, options?.source);
      setLikeQuota(result.quota);
      if (result.outcome === "matched" && result.matchId) {
        profileCache.remember(profile);
        commit(
          withServerDuo(socialRef.current, {
            duoId: result.matchId,
            profileId: profile.id,
            createdAt: Date.now(),
            me: null,
            activity: null,
          }),
        );
      }
      return result.outcome;
    },
    [commit],
  );

  const blockProfile = useCallback(
    async (profileId: ProfileId) => {
      await discoveryService.block(profileId);
      commit(applyBlock(socialRef.current, profileId));
    },
    [commit],
  );

  const unblockProfile = useCallback(async (profileId: ProfileId) => {
    await discoveryService.unblock(profileId);
  }, []);

  // ---------------------------------------------------------------- duos

  /** Runs a Duo transition with the other person's profile at hand. */
  const withPartner = useCallback(
    <T,>(
      duoId: DuoId,
      update: (duo: Duo, partner: DiscoveryProfile, now: number) => { duo: Duo; value: T },
      events: (value: T, now: number) => DuoEvent[] = () => [],
    ): T | null => {
      const state = socialRef.current;
      const partner = duoProfile(state, duoId);
      if (!partner) return null;
      const now = Date.now();
      const result = updateDuoWith(state, duoId, (duo) => update(duo, partner, now));
      commit(result.state, result.value === null ? [] : events(result.value, now));
      return result.value;
    },
    [commit],
  );

  /** For transitions that don't return anything. */
  const onDuo = useCallback(
    (duoId: DuoId, update: (duo: Duo, partner: DiscoveryProfile, now: number) => Duo, events: DuoEvent[] = []) => {
      withPartner(duoId, (duo, partner, now) => ({ duo: update(duo, partner, now), value: true }), () => events);
    },
    [withPartner],
  );

  // "Seen" goes to the server a few seconds after the first look, once for all the
  // looks in between (the device shows it at once; a Duo kept open marks everything
  // that arrives as seen).
  const syncSeen = useCallback((duoId: DuoId) => {
    if (seenTimers.current.has(duoId)) return;
    const timer = window.setTimeout(() => {
      seenTimers.current.delete(duoId);
      duoService.markSeen(duoId, { duo: true }).catch(() => undefined); // the next look retries
    }, SEEN_SYNC_MS);
    seenTimers.current.set(duoId, timer);
  }, []);
  useEffect(() => {
    const timers = seenTimers.current;
    return () => {
      for (const timer of timers.values()) window.clearTimeout(timer);
      timers.clear();
    };
  }, []);

  /**
   * Asks the server about one Duo (opening it): the partner's card is refreshed,
   * and a Duo the server has ended (410) ends here too. One that isn't available
   * (404: the other person is suspended) is settled by re-reading the matches.
   */
  const syncDuo = useCallback(
    async (duoId: DuoId, signal?: AbortSignal) => {
      try {
        const snapshot = await duoService.get(duoId, signal);
        profileCache.remember(snapshot.partner.profile);
        const state = withServerDuo(socialRef.current, {
          duoId,
          profileId: snapshot.partner.profile.id,
          createdAt: snapshot.createdAt,
          me: snapshot.me,
          activity: snapshot.activity,
          games: snapshot.games,
          afterDark: snapshot.afterDark,
          naming: snapshot.naming,
        });
        commit(
          wordWaiting(
            withSavedPlan(withConversation(state, duoId, snapshot.conversation), duoId, snapshot.savedPlanRunId),
          ),
        );
      } catch (error) {
        if (!isApiError(error)) throw error;
        if (error.status === 410) commit(applyUnmatch(socialRef.current, duoId, Date.now()));
        else if (error.status === 404) await refreshMatches().catch(() => undefined);
        // Offline or a server problem: the Duo stays as this device has it.
      }
    },
    [commit, refreshMatches, wordWaiting],
  );

  const markDuoSeen = useCallback(
    (duoId: DuoId) => {
      commit(applyMarkSeen(socialRef.current, duoId, Date.now()));
      syncSeen(duoId);
    },
    [commit, syncSeen],
  );

  const markMomentsSeen = useCallback(
    (duoId: DuoId) => {
      const state = socialRef.current;
      const next = applyMarkMomentsSeen(state, duoId, Date.now());
      if (next === state) return;
      commit(next);
      duoService.markSeen(duoId, { moments: true }).catch(() => undefined);
    },
    [commit],
  );

  /** Mutes or unmutes a Duo on the server; the switch moves at once and moves back on failure. */
  const setDuoMuted = useCallback(
    async (duoId: DuoId, muted: boolean) => {
      commit(applyMute(socialRef.current, duoId, muted));
      try {
        const saved = await duoService.setMuted(duoId, muted);
        commit(applyMute(socialRef.current, duoId, saved.muted));
      } catch (error) {
        commit(applyMute(socialRef.current, duoId, !muted));
        throw error;
      }
    },
    [commit],
  );

  const unmatch = useCallback(
    (duoId: DuoId) => {
      // Ends it for both on the server; if that fails, the next sync still shows it ended here.
      likesService.unmatch(duoId).catch(() => undefined);
      commit(applyUnmatch(socialRef.current, duoId, Date.now()));
    },
    [commit],
  );

  // -------------------------------------------------------- conversation

  // The conversation is the server's. The chat loads it; the socket keeps it current.
  const loadedChats = useRef(new Set<DuoId>());
  // The newest seq this app has told the server the student read, per Duo.
  const readSent = useRef(new Map<DuoId, number>());
  // Duos where the other person is typing right now (from the socket; it fades).
  const [typingIn, setTypingIn] = useState<ReadonlySet<DuoId>>(() => new Set());
  const typingTimers = useRef(new Map<DuoId, number>());

  const setTyping = useCallback((duoId: DuoId, typing: boolean, forMs = PARTNER_TYPING_MS) => {
    window.clearTimeout(typingTimers.current.get(duoId));
    typingTimers.current.delete(duoId);
    if (typing) {
      typingTimers.current.set(
        duoId,
        window.setTimeout(() => setTyping(duoId, false), forMs),
      );
    }
    setTypingIn((current) => {
      if (current.has(duoId) === typing) return current;
      const next = new Set(current);
      if (typing) next.add(duoId);
      else next.delete(duoId);
      return next;
    });
  }, []);
  useEffect(() => {
    const timers = typingTimers.current;
    return () => {
      for (const timer of timers.values()) window.clearTimeout(timer);
      timers.clear();
    };
  }, []);

  /**
   * The chat opened (or the app came back online): the newest messages, or
   * what's new since.
   *
   * `fresh` asks for the newest page instead of only what came after what's
   * loaded. An edited or deleted message keeps its seq, so asking for "after
   * the newest" would never bring the change back.
   */
  const openConversation = useCallback(
    async (duoId: DuoId, fresh = false) => {
      const duo = findDuo(socialRef.current, duoId);
      const loaded = duo?.messages.reduce((latest, m) => Math.max(latest, m.seq ?? 0), 0) ?? 0;
      const incremental = !fresh && loadedChats.current.has(duoId) && loaded > 0;
      const page = await chatService.page(duoId, incremental ? { after: loaded } : {});
      loadedChats.current.add(duoId);
      let next = withServerMessages(
        socialRef.current,
        duoId,
        page.messages,
        page.partnerReadUpTo,
      );
      next = withPartnerDelivered(next, duoId, page.partnerDeliveredUpTo);
      if (page.partnerReadUpTo !== null) {
        next = withPartnerRead(next, duoId, page.partnerReadUpTo, page.partnerReadAt ?? Date.now());
      }
      commit(next);
      // Tell them this device has it: their second tick. Not gated by the
      // receipts setting — "it arrived" is the sender's own business.
      const newest = page.messages.reduce((latest, m) => Math.max(latest, m.seq ?? 0), 0);
      if (newest > 0) void chatService.markDelivered(duoId, newest).catch(() => undefined);
    },
    [commit],
  );

  /** What's loaded in this Duo's chat has been seen (how the other person gets "Read"). */
  const readConversation = useCallback(
    (duoId: DuoId) => {
      const duo = findDuo(socialRef.current, duoId);
      if (!duo) return;
      const newest = duo.messages.reduce(
        (latest, m) => (m.from === "them" ? Math.max(latest, m.seq ?? 0) : latest),
        0,
      );
      commit(withViewerRead(socialRef.current, duoId, newest));
      if (newest <= (readSent.current.get(duoId) ?? 0)) return;
      readSent.current.set(duoId, newest);
      chatService.markRead(duoId, newest).catch(() => readSent.current.delete(duoId));
    },
    [commit],
  );

  /** Sends one message (named by the app, so a retry never makes a second one). */
  const deliver = useCallback(
    async (duoId: DuoId, clientId: string, text: string) => {
      try {
        const message = await chatService.send(duoId, clientId, text);
        commit(withServerMessages(socialRef.current, duoId, [message]));
      } catch (error) {
        commit(withMessageStatus(socialRef.current, duoId, clientId, "failed"));
        if (isApiError(error) && error.status === 410) {
          commit(applyUnmatch(socialRef.current, duoId, Date.now()));
        }
        // The plan refused it, not the server: close the composer and offer
        // the upgrade instead of leaving a retry that will be refused again.
        if (isApiError(error) && error.status === 402) {
          // The words are kept with the lock, not lost: this is the moment
          // they most want them delivered, and the plan is what stands in
          // the way. See `chatLock`.
          chatLock.set({
            duoId,
            message: error.message,
            detail: error.detail,
            draft: text,
            planId: likeQuotaRef.current?.planId ?? "free",
          });
        }
      }
    },
    [commit],
  );

  const sendMessage = useCallback(
    (duoId: DuoId, text: string) => {
      const now = Date.now();
      const clientId = crypto.randomUUID();
      const message: Message = {
        id: clientId,
        clientId,
        seq: null,
        from: "me",
        text,
        time: now,
        status: "sending",
        reactions: [],
        editedAt: null,
        deleted: false,
      };
      commit(withPendingMessage(socialRef.current, duoId, message), [
        { type: "duo:message_sent", duoId, who: "me", messageId: clientId, at: now },
      ]);
      void deliver(duoId, clientId, text);
    },
    [commit, deliver],
  );

  const retryMessage = useCallback(
    (duoId: DuoId, messageId: string) => {
      const message = findDuo(socialRef.current, duoId)?.messages.find((m) => m.id === messageId);
      if (!message || message.clientId === null || message.seq !== null) return;
      commit(withMessageStatus(socialRef.current, duoId, message.clientId, "sending"));
      void deliver(duoId, message.clientId, message.text);
    },
    [commit, deliver],
  );

  const editMessage = useCallback(
    async (duoId: DuoId, messageId: string, text: string) => {
      const message = await chatService.edit(duoId, messageId, text);
      commit(withServerMessages(socialRef.current, duoId, [message]));
    },
    [commit],
  );

  const deleteMessage = useCallback(
    async (duoId: DuoId, messageId: string) => {
      // The tombstone comes back from the server: the other person sees that
      // something was removed, so this side must show it too.
      const message = await chatService.deleteForEveryone(duoId, messageId);
      commit(withServerMessages(socialRef.current, duoId, [message]));
    },
    [commit],
  );

  const hideMessage = useCallback(
    async (duoId: DuoId, messageId: string) => {
      const before = socialRef.current;
      commit(withoutMessage(before, duoId, messageId));
      try {
        await chatService.hideForMe(duoId, messageId);
      } catch (error) {
        commit(before); // it's still there for them; put it back
        throw error;
      }
    },
    [commit],
  );

  const setStarter = useCallback(
    (duoId: DuoId, starter: ConversationStarter | null) =>
      commit(applySetStarter(socialRef.current, duoId, starter)),
    [commit],
  );

  /** Sets the student's reaction (the same emoji again takes it back); saved on the server. */
  const reactToMessage = useCallback(
    (duoId: DuoId, messageId: string, emoji: MessageReactionEmoji) => {
      const message = findDuo(socialRef.current, duoId)?.messages.find((m) => m.id === messageId);
      if (!message || message.seq === null) return;
      const mine = message.reactions.find((reaction) => reaction.from === "me");
      const next = mine?.emoji === emoji ? null : emoji;
      const now = Date.now();
      commit(
        withMessageReaction(socialRef.current, duoId, messageId, "me", next, now),
        next
          ? [{ type: "duo:reaction_added", duoId, who: "me", target: { kind: "message", messageId }, emoji: next, at: now }]
          : [],
      );
      chatService.react(duoId, messageId, next).then(
        (saved) => commit(withServerMessages(socialRef.current, duoId, [saved])),
        () =>
          commit(
            withMessageReaction(socialRef.current, duoId, messageId, "me", mine?.emoji ?? null, mine?.at ?? now),
          ),
      );
    },
    [commit],
  );

  /** The student is typing in this Duo's chat (the other person sees "typing…"). */
  const sendTyping = useCallback((duoId: DuoId) => realtime.typing(duoId), []);
  const stopTyping = useCallback((duoId: DuoId) => realtime.stopTyping(duoId), []);
  const reactToScreening = useCallback(
    (duoId: DuoId, emoji: MovieEmoji) => realtime.movieReaction(duoId, emoji),
    [],
  );

  const isPartnerTyping = useCallback((duoId: DuoId) => typingIn.has(duoId), [typingIn]);

  // ---------------------------------------------------------- activities

  /**
   * The other person's first name, for the words of a moment or starter; null
   * while their profile isn't known (a live event before the matches arrive).
   * Those words start with the name, so they wait for it rather than read
   * "them took it" (wordWaiting words them once it's here).
   */
  const partnerNameOf = useCallback((duoId: DuoId): string | null => {
    const name = duoProfile(socialRef.current, duoId)?.name ?? null;
    if (name === null) unworded.current.add(duoId);
    return name;
  }, []);

  // Duos whose games summary is being read again, and whether another game
  // finished while that read was on its way (it then reads once more).
  const gamesSync = useRef(new Map<DuoId, boolean>());

  /**
   * Reads the Duo's games summary from the server again, after a game finished.
   * How often each game was played and how the last one went are the server's,
   * never worked out here. One read per Duo at a time.
   */
  const refreshGames = useCallback(
    (duoId: DuoId) => {
      const sync = gamesSync.current;
      if (sync.has(duoId)) {
        sync.set(duoId, true);
        return;
      }
      sync.set(duoId, false);
      const read = async (): Promise<void> => {
        try {
          const snapshot = await duoService.get(duoId);
          commit(withServerGames(socialRef.current, duoId, snapshot.games));
        } catch {
          // Offline, or the Duo is gone: opening it again reads the summary.
        }
        if (sync.get(duoId)) {
          sync.set(duoId, false);
          return read();
        }
        sync.delete(duoId);
      };
      void read();
    },
    [commit],
  );

  /**
   * A run as the server showed it, merged into its Duo (the higher version wins).
   * A finish is worded as it's merged, from its game's question deck, so one that
   * arrives before the deck waits for it. If the deck can't be fetched the finish
   * isn't taken: the device's copy stays as it was, so the next time the Duo is read
   * (opening it, a reconnect) it is seen finishing, worded, with its opener.
   */
  const applyRun = useCallback(
    (duoId: DuoId, run: DuoActivityRun, events: DuoEvent[] = []) => {
      const merge = () => {
        const before = findDuo(socialRef.current, duoId);
        commit(withActivityRun(socialRef.current, duoId, run, partnerNameOf(duoId)), events);
        // A game seen finishing, by a response or a live event (whichever comes first;
        // the other finds it finished already): its played count and last result change.
        if (finishedSince(before, findDuo(socialRef.current, duoId))) refreshGames(duoId);
      };
      const decks = run.status === "completed" ? loadDecks([run.kind]) : null;
      if (decks) void decks.then(merge, () => undefined);
      else merge();
    },
    [commit, partnerNameOf, refreshGames],
  );

  /**
   * One call to the activities on the server. Its answer is the run as the viewer
   * sees it now; a Duo that ended (410) ends here too. Failures reach the screen.
   */
  const activityCall = useCallback(
    async (
      duoId: DuoId,
      call: () => Promise<DuoActivityRun>,
      events: (run: DuoActivityRun) => DuoEvent[] = () => [],
    ): Promise<DuoActivityRun> => {
      try {
        const run = await call();
        applyRun(duoId, run, events(run));
        return run;
      } catch (error) {
        if (duoHasEnded(error)) commit(applyUnmatch(socialRef.current, duoId, Date.now()));
        throw error;
      }
    },
    [applyRun, commit],
  );

  // Duos whose runs this app has loaded: re-read after a reconnect.
  const loadedActivities = useRef(new Set<DuoId>());

  /** The Duo's runs from the server (it opened, or the app reconnected). */
  const loadActivities = useCallback(
    async (duoId: DuoId) => {
      // The shared history is asked for with the runs, not after them: it's one wait
      // instead of two. It is only put in after the runs, though (below), and a
      // failure here is not fatal to the Duo.
      const history = duoService.moments(duoId, { limit: 100 }).catch(() => null);
      const runs = await activityService.list(duoId, { limit: 100 });
      const reload = loadedActivities.current.has(duoId);
      loadedActivities.current.add(duoId);
      const partnerName = partnerNameOf(duoId);
      const before = findDuo(socialRef.current, duoId);
      commit(withActivityRuns(socialRef.current, duoId, runs, partnerName));
      // Read again after a reconnect: a game that finished while the app was away
      // changes the games summary too. (Opening the Duo reads it with the Duo.)
      if (reload && finishedSince(before, findDuo(socialRef.current, duoId))) refreshGames(duoId);

      // The shared history goes in only after the runs: an activity's moment is
      // worded from its run, so putting it in first would skip every moment that
      // came from one. The timeline is what makes a song loved weeks ago reachable
      // at all, so a failure to read it leaves the Duo open — the wall simply shows
      // what this session has seen, and retries on the next visit.
      const page = await history;
      if (page) commit(withSharedMoments(socialRef.current, duoId, page.items, partnerName));

      // What a finished run says (its moment, its opener) comes from its game's
      // question deck. The games are shown without waiting for it, which on a slow
      // connection can take a while, and worded when it arrives. A deck that can't be
      // fetched leaves them unworded until the Duo is opened again.
      void loadDecks(runs.filter((run) => run.status === "completed").map((run) => run.kind))?.then(
        () => {
          const name = partnerNameOf(duoId);
          commit(withActivityRuns(socialRef.current, duoId, runs, name));
          if (page) commit(withSharedMoments(socialRef.current, duoId, page.items, name));
        },
        () => undefined,
      );
    },
    [commit, partnerNameOf, refreshGames],
  );

  const startActivity = useCallback(
    (duoId: DuoId, kind: ActivityKind) =>
      activityCall(
        duoId,
        () => activityService.start(duoId, kind),
        (run) =>
          run.startedBy === "me"
            ? [{ type: "duo:activity_started", duoId, who: "me", kind, runId: run.id, at: Date.now() }]
            : [],
      ),
    [activityCall],
  );

  const refreshActivity = useCallback(
    (duoId: DuoId, runId: string) => activityCall(duoId, () => activityService.get(duoId, runId)),
    [activityCall],
  );

  const answerActivity = useCallback(
    (duoId: DuoId, runId: string, roundKey: string, answer: ActivityAnswer, commandId: string) =>
      activityCall(
        duoId,
        () => activityService.answer(duoId, runId, commandId, roundKey, answer),
        (run) => [
          { type: "duo:activity_response", duoId, who: "me", kind: run.kind, runId, at: Date.now() },
        ],
      ),
    [activityCall],
  );

  const endActivity = useCallback(
    (duoId: DuoId, runId: string) => activityCall(duoId, () => activityService.end(duoId, runId)),
    [activityCall],
  );

  const revealRun = useCallback(
    (duoId: DuoId, runId: string) =>
      activityCall(
        duoId,
        () => activityService.reveal(duoId, runId),
        (run) => [{ type: "duo:activity_completed", duoId, kind: run.kind, runId, at: Date.now() }],
      ),
    [activityCall],
  );

  const savePlan = useCallback(
    (duoId: DuoId, runId: string) => activityCall(duoId, () => activityService.savePlan(duoId, runId)),
    [activityCall],
  );

  const nextMovieRound = useCallback(
    (duoId: DuoId, runId: string, after: number) =>
      activityCall(duoId, () => activityService.nextMovieRound(duoId, runId, after)),
    [activityCall],
  );

  const chooseMovie = useCallback(
    (duoId: DuoId, runId: string, movieId: string) =>
      activityCall(duoId, () => activityService.chooseMovie(duoId, runId, movieId)),
    [activityCall],
  );

  // --------------------------------------------------------------- rooms

  /**
   * One call to the rooms on the server. A Duo that ended (410) ends here too;
   * the failure reaches the screen.
   */
  const roomsCall = useCallback(
    async <T,>(duoId: DuoId, call: () => Promise<T>): Promise<T> => {
      try {
        return await call();
      } catch (error) {
        if (duoHasEnded(error)) commit(applyUnmatch(socialRef.current, duoId, Date.now()));
        throw error;
      }
    },
    [commit],
  );

  // Duos whose rooms this app has loaded: re-read after a reconnect.
  const loadedRooms = useRef(new Set<DuoId>());

  /** Everything shared in a Duo's rooms, from the server (the Duo opened). */
  const loadRooms = useCallback(
    async (duoId: DuoId) => {
      const loaded = await roomsCall(duoId, () => roomsService.rooms(duoId));
      loadedRooms.current.add(duoId);
      commit(updateDuo(socialRef.current, duoId, (duo) => rooms.withRooms(duo, loaded)));
    },
    [commit, roomsCall],
  );

  /** Where the music and film are, from the server, replacing what this device thought. */
  const reloadMedia = useCallback(
    async (duoId: DuoId) => {
      const media = await roomsService.media(duoId);
      commit(updateDuo(socialRef.current, duoId, (duo) => rooms.withMedia(duo, media, { force: true })));
    },
    [commit],
  );

  /** The viewer is in a room: recorded here, and told to the other person (presence). */
  const enterRoom = useCallback(
    (duoId: DuoId, room: DuoRoomId, activity: ActivityKind | null = null) => {
      realtime.enterRoom(duoId, room, activity);
      onDuo(
        duoId,
        (duo, _partner, now) => rooms.enterRoom(duo, room, now),
        [{ type: "duo:joined", duoId, who: "me", room, at: Date.now() }],
      );
    },
    [onDuo],
  );

  const leaveRoom = useCallback(
    (duoId: DuoId, room: DuoRoomId) => {
      realtime.leaveRoom(duoId, room);
      duoSync.publish({ type: "duo:left", duoId, who: "me", room, at: Date.now() });
    },
    [],
  );

  /**
   * Play, pause, seek… for both of you. It shows here at once (the next version);
   * the server's state follows, and wins. Over the live connection when it's
   * open, else by REST. A command that fails puts back what the server says.
   */
  const mediaCommand = useCallback(
    (duoId: DuoId, media: "music" | "movie", asked: MediaCommand) => {
      const command = wholeMs(asked);
      const now = Date.now();
      commit(updateDuo(socialRef.current, duoId, (duo) => rooms.withCommand(duo, media, command, now)));
      duoSync.publish(
        command.action === "play" || command.action === "pause"
          ? { type: command.action === "play" ? "duo:media_play" : "duo:media_pause", duoId, who: "me", media, at: now }
          : { type: "duo:media_play", duoId, who: "me", media, at: now },
      );
      if (realtime.mediaCommand(duoId, media, command)) return;
      roomsCall(duoId, () => roomsService.command(duoId, media, command)).then(
        (states) => commit(updateDuo(socialRef.current, duoId, (duo) => rooms.withMedia(duo, states))),
        () => {
          reloadMedia(duoId).catch(() => undefined);
        },
      );
    },
    [commit, roomsCall, reloadMedia],
  );

  const addToQueue = useCallback(
    async (duoId: DuoId, trackId: string) => {
      const item = await roomsCall(duoId, () => roomsService.addToQueue(duoId, trackId));
      commit(updateDuo(socialRef.current, duoId, (duo) => rooms.withQueueItems(duo, [item])));
    },
    [commit, roomsCall],
  );

  /** Reacts to a song (the same emoji again takes it back). */
  const reactToTrack = useCallback(
    async (duoId: DuoId, trackId: string, emoji: MusicReactionEmoji) => {
      const mine = findDuo(socialRef.current, duoId)?.music.reactions.find(
        (reaction) => reaction.trackId === trackId && reaction.from === "me",
      );
      const next = mine?.emoji === emoji ? null : emoji;
      if (next) {
        duoSync.publish({
          type: "duo:reaction_added",
          duoId,
          who: "me",
          target: { kind: "track", trackId },
          emoji: next,
          at: Date.now(),
        });
      }
      const result = await roomsCall(duoId, () => roomsService.reactToTrack(duoId, trackId, next));
      commit(
        updateDuo(socialRef.current, duoId, (duo) =>
          rooms.withTrackReactions(duo, result.trackId, result.reactions, result.moment),
        ),
      );
    },
    [commit, roomsCall],
  );

  /** "That scene…" for the film being watched. */
  const reactToScene = useCallback(
    async (duoId: DuoId, movieId: string, reaction: SceneReactionKind) => {
      duoSync.publish({
        type: "duo:reaction_added",
        duoId,
        who: "me",
        target: { kind: "scene", movieId },
        emoji: "💬",
        at: Date.now(),
      });
      const result = await roomsCall(duoId, () => roomsService.reactToScene(duoId, movieId, reaction));
      commit(
        updateDuo(socialRef.current, duoId, (duo) =>
          rooms.withSceneReactions(duo, result.movieId, result.reactions, result.moment),
        ),
      );
    },
    [commit, roomsCall],
  );

  const setSubtitles = useCallback(
    (duoId: DuoId, on: boolean) => commit(updateDuo(socialRef.current, duoId, (duo) => rooms.setSubtitles(duo, on))),
    [commit],
  );

  // ---------------------------------------------------------- invitations

  const sendInvitation = useCallback(
    async (duoId: DuoId, room: DuoRoomId, activity: ActivityKind | null) => {
      const invitation = await roomsCall(duoId, () => roomsService.invite(duoId, room, activity));
      commit(updateDuo(socialRef.current, duoId, (duo) => rooms.withInvitation(duo, invitation)), [
        { type: "duo:invitation", duoId, who: "me", invitationId: invitation.id, room, status: invitation.status, at: Date.now() },
      ]);
    },
    [commit, roomsCall],
  );

  const respondToInvitation = useCallback(
    async (duoId: DuoId, invitationId: string, accept: boolean) => {
      const invitation = await roomsCall(duoId, () => roomsService.respond(duoId, invitationId, accept));
      commit(updateDuo(socialRef.current, duoId, (duo) => rooms.withInvitation(duo, invitation)), [
        {
          type: "duo:invitation",
          duoId,
          who: "me",
          invitationId,
          room: invitation.room,
          status: invitation.status,
          at: Date.now(),
        },
      ]);
    },
    [commit, roomsCall],
  );

  /** The viewer has seen an invitation from the other person (they see "Waiting for…"). */
  const seeInvitation = useCallback(
    (duoId: DuoId, invitationId: string) => {
      roomsService.seen(duoId, invitationId).then(
        (invitation) => commit(updateDuo(socialRef.current, duoId, (duo) => rooms.withInvitation(duo, invitation))),
        () => undefined, // seeing it again later says so then
      );
    },
    [commit],
  );

  // ------------------------------------------------------------ realtime

  // The live connection belongs to a verified student (it needs a college, the
  // live check and the card), and ends with the session.
  const liveAllowed = session.status === "signedIn" && fullyVerified(session.user);
  useEffect(() => realtime.onStatus(setRealtimeStatus), []);
  useEffect(() => {
    if (!liveAllowed) return;
    realtime.start();
    realtime.setVisible(document.visibilityState === "visible");
    const onVisibility = () => {
      const visible = document.visibilityState === "visible";
      realtime.setVisible(visible);
      if (visible) realtime.wake();
    };
    const onOnline = () => realtime.wake();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", onOnline);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", onOnline);
      realtime.stop();
      setPresence({});
    };
  }, [liveAllowed, owner]);

  // What the server says live. After a reconnect, what was missed is re-read.
  const readyCount = useRef(0);
  useEffect(() => {
    readyCount.current = 0;
  }, [owner]);
  useEffect(
    () =>
      realtime.on((event) => {
        switch (event.type) {
          case "ready":
            readyCount.current += 1;
            if (readyCount.current > 1) {
              refreshMatches().catch(() => undefined);
              // Only the Duo on screen (the one this app has joined) is read again now: it
              // is the one the student can see missing something. Every other Duo is
              // read when it is opened, which always reads it, so after a deploy brings
              // every phone back at once the server isn't asked for them all.
              for (const duoId of loadedChats.current) {
                if (realtime.isJoined(duoId)) openConversation(duoId).catch(() => undefined);
              }
              // The Duo first: an After dark switch flipped while away (its event missed)
              // decides which runs stay shown, as on `duo:after-dark`.
              for (const duoId of loadedActivities.current) {
                if (!realtime.isJoined(duoId)) continue;
                void syncDuo(duoId)
                  .then(() => loadActivities(duoId))
                  .catch(() => undefined);
              }
              for (const duoId of loadedRooms.current) {
                if (realtime.isJoined(duoId)) loadRooms(duoId).catch(() => undefined);
              }
            }
            return;
          case "message:new": {
            const message = toMessage(event.message);
            const known = findDuo(socialRef.current, event.duoId)?.messages.some((m) => m.id === message.id);
            let state = withServerMessages(socialRef.current, event.duoId, [message]);
            if (message.from === "them" && !known) {
              state = withUnreadFromThem(state, event.duoId);
              setTyping(event.duoId, false);
            }
            commit(
              state,
              message.from === "them" && !known
                ? [{ type: "duo:message_sent", duoId: event.duoId, who: "them", messageId: message.id, at: message.time }]
                : [],
            );
            return;
          }
          case "message:reaction":
            commit(
              withMessageReaction(socialRef.current, event.duoId, event.messageId, event.from, event.emoji, Date.parse(event.at)),
              event.emoji && event.from === "them"
                ? [{ type: "duo:reaction_added", duoId: event.duoId, who: "them", target: { kind: "message", messageId: event.messageId }, emoji: event.emoji, at: Date.parse(event.at) }]
                : [],
            );
            return;
          case "message:read":
            commit(
              withPartnerRead(
                socialRef.current,
                event.duoId,
                event.upToSeq,
                Date.parse(event.at),
              ),
            );
            return;
          case "message:delivered":
            commit(withPartnerDelivered(socialRef.current, event.duoId, event.upToSeq));
            return;
          case "message:changed":
            // The words never travel in an event: re-read that conversation.
            // The words never travel in an event, and an edit keeps its seq,
            // so this has to be a fresh page rather than "what's new since".
            openConversation(event.duoId, true).catch(() => undefined);
            return;
          case "message:removed":
            commit(withoutMessage(socialRef.current, event.duoId, event.messageId));
            return;
          case "typing":
            setTyping(event.duoId, true);
            return;
          case "movie:reaction":
            duoSync.publish({
              type: "duo:reaction_added",
              duoId: event.duoId,
              who: "them",
              target: { kind: "screening" },
              emoji: event.emoji,
              at: Date.parse(event.at),
            });
            return;
          case "typing:stop":
            if (typingTimers.current.has(event.duoId)) {
              setTyping(event.duoId, true, TYPING_STOP_GRACE_MS);
            }
            return;
          case "activity:started":
          case "activity:revealed":
          case "activity:completed":
          case "activity:updated": {
            const run = runOf(event.run);
            if (!run) return; // a kind this build doesn't know: skipped (said once), never thrown here
            const at = Date.parse(event.at);
            applyRun(
              event.duoId,
              run,
              event.type === "activity:started" && run.startedBy === "them"
                ? [{ type: "duo:activity_started", duoId: event.duoId, who: "them", kind: run.kind, runId: run.id, at }]
                : event.type === "activity:revealed" || event.type === "activity:completed"
                  ? [{ type: "duo:activity_completed", duoId: event.duoId, kind: run.kind, runId: run.id, at }]
                  : [],
            );
            return;
          }
          case "invitation:new":
          case "invitation:updated": {
            const invitation = toInvitation(event.invitation);
            commit(
              updateDuo(socialRef.current, event.duoId, (duo) => rooms.withInvitation(duo, invitation)),
              invitation.from === "them"
                ? [{ type: "duo:invitation", duoId: event.duoId, who: "them", invitationId: invitation.id, room: invitation.room, status: invitation.status, at: Date.parse(event.at) }]
                : [],
            );
            return;
          }
          case "queue:added":
            commit(
              updateDuo(socialRef.current, event.duoId, (duo) =>
                rooms.withQueueItems(duo, event.items.map(toQueueItem)),
              ),
            );
            return;
          case "track:reaction": {
            const result = toTrackReactions(event);
            const before = findDuo(socialRef.current, event.duoId)?.music.reactions.find(
              (reaction) => reaction.trackId === result.trackId && reaction.from === "them",
            );
            const theirs = result.reactions.find((reaction) => reaction.from === "them");
            commit(
              updateDuo(socialRef.current, event.duoId, (duo) =>
                rooms.withTrackReactions(duo, result.trackId, result.reactions, result.moment),
              ),
              theirs && theirs.emoji !== before?.emoji
                ? [{ type: "duo:reaction_added", duoId: event.duoId, who: "them", target: { kind: "track", trackId: result.trackId }, emoji: theirs.emoji, at: theirs.at }]
                : [],
            );
            return;
          }
          case "scene:reaction": {
            const result = toSceneReactions(event);
            const before = findDuo(socialRef.current, event.duoId)?.movie.sceneReactions.some(
              (reaction) => reaction.movieId === result.movieId && reaction.from === "them",
            );
            const theirs = result.reactions.find((reaction) => reaction.from === "them");
            commit(
              updateDuo(socialRef.current, event.duoId, (duo) =>
                rooms.withSceneReactions(duo, result.movieId, result.reactions, result.moment),
              ),
              theirs && !before
                ? [{ type: "duo:reaction_added", duoId: event.duoId, who: "them", target: { kind: "scene", movieId: result.movieId }, emoji: "💬", at: theirs.at }]
                : [],
            );
            return;
          }
          case "media:state": {
            const playback = toPlayback(event.state);
            commit(
              updateDuo(socialRef.current, event.duoId, (duo) =>
                event.state.media === "music"
                  ? rooms.withMusicPlayback(duo, event.state.itemId ?? null, playback)
                  : rooms.withMoviePlayback(duo, event.state.movieId ?? null, playback),
              ),
            );
            return;
          }
          case "error":
            // A play/pause the server refused: show what it says instead.
            if (event.command === "media:command" && event.duoId) {
              reloadMedia(event.duoId).catch(() => undefined);
            }
            return;
          case "activity:answered":
          case "activity:ready": {
            // No answer comes with these: re-read the run as the viewer may see it.
            const { duoId, runId } = event;
            if (event.type === "activity:answered" && event.by === "them") {
              duoSync.publish({
                type: "duo:activity_response",
                duoId,
                who: "them",
                kind: event.kind,
                runId,
                at: Date.parse(event.at),
              });
            }
            activityService.get(duoId, runId).then(
              (run) => applyRun(duoId, run),
              () => undefined, // the next load (opening the Duo, a reconnect) catches up
            );
            return;
          }
          case "match:new":
            refreshMatches().catch(() => undefined);
            return;
          case "duo:ended":
            window.clearTimeout(seenTimers.current.get(event.duoId));
            seenTimers.current.delete(event.duoId);
            commit(applyUnmatch(socialRef.current, event.duoId, Date.parse(event.at)));
            setPresence((current) => {
              const { [event.duoId]: _ended, ...rest } = current;
              return rest;
            });
            return;
          case "duo:after-dark":
            // The shelf may have appeared or gone for both: the Duo (both switches,
            // games played) and its runs, as the server now shows them.
            void syncDuo(event.duoId)
              .then(() => Promise.all([loadActivities(event.duoId), loadRooms(event.duoId)]))
              .catch(() => undefined);
            return;
          case "duo:named":
            // The name, a proposal or the other member's board switch changed.
            void syncDuo(event.duoId).catch(() => undefined);
            return;
          case "presence:update":
            setPresence((current) => ({
              ...current,
              [event.duoId]: presenceFromEvent(event),
            }));
            return;
          case "session:revoked":
            if (sessionRef.current.status === "signedIn") enterSession(null, null);
            return;
          default:
            return;
        }
      }),
    [commit, refreshMatches, enterSession, openConversation, setTyping, applyRun, loadActivities, loadRooms, reloadMedia, syncDuo],
  );

  /**
   * The viewer's own After dark switch: it moves at once and moves back on failure.
   * The server answers with both switches, and the Duo's runs are read again, since
   * the shelf may have just appeared or gone.
   */
  const setDuoAfterDark = useCallback(
    async (duoId: DuoId, on: boolean) => {
      const before = findDuo(socialRef.current, duoId)?.afterDark;
      if (before) commit(applyAfterDark(socialRef.current, duoId, { ...before, mine: on }));
      try {
        const saved = await duoService.setAfterDark(duoId, on);
        commit(applyAfterDark(socialRef.current, duoId, saved));
      } catch (error) {
        if (before) commit(applyAfterDark(socialRef.current, duoId, before));
        throw error;
      }
      await Promise.all([loadActivities(duoId), loadRooms(duoId)]).catch(() => undefined);
    },
    [commit, loadActivities, loadRooms],
  );

  const proposeDuoName = useCallback(
    async (duoId: DuoId, name: string) => {
      commit(applyNaming(socialRef.current, duoId, await duoService.proposeName(duoId, name)));
    },
    [commit],
  );

  const answerDuoName = useCallback(
    async (duoId: DuoId, accept: boolean) => {
      commit(applyNaming(socialRef.current, duoId, await duoService.answerName(duoId, accept)));
    },
    [commit],
  );

  const setDuoBoard = useCallback(
    async (duoId: DuoId, change: { hidden?: boolean; showName?: boolean }) => {
      commit(applyNaming(socialRef.current, duoId, await duoService.setBoard(duoId, change)));
    },
    [commit],
  );

  // The server closed the connection saying "sign in": check with a REST call.
  useEffect(() => {
    if (realtimeStatus !== "unauthorized") return;
    authService.currentSession().then(
      (user) => {
        if (!user && sessionRef.current.status === "signedIn") enterSession(null, null);
      },
      () => undefined,
    );
  }, [realtimeStatus, enterSession]);

  const presenceOf = useCallback(
    (duoId: DuoId): DuoPresence => {
      const known = presence[duoId] ?? UNKNOWN_PRESENCE;
      return realtimeStatus === "reconnecting" ? { ...known, reconnecting: true } : known;
    },
    [presence, realtimeStatus],
  );

  const setFlag = useCallback(
    (flag: keyof SocialFlags) => {
      const current = socialRef.current;
      if (current.flags[flag]) return;
      commit({ ...current, flags: { ...current.flags, [flag]: true } });
    },
    [commit],
  );

  const finishPlanStep = useCallback(() => setFlag("planStepDone"), [setFlag]);

  const value = useMemo<AppContextValue>(
    () => ({
      session,
      retrySession,
      completeSignIn,
      completeHumanVerification,
      completeIdVerification,
      onboardingComplete,
      currentUser,
      settings,
      plan,
      accountEmail,
      planStepDone: social.flags.planStepDone,
      finishPlanStep,
      completeOnboarding,
      saveProfile,
      profilePhotos,
      saveProfilePhotos,
      updateSettings,
      logOut,
      clearThisDevice,
      deleteAccount,
      clearDeviceDuos,
      preferences,
      updatePreferences,
      likeQuota,
      refreshQuota,
      likeProfile,
      refreshMatches,
      blockProfile,
      unblockProfile,
      duos: social.duos,
      deletedPartnerDuos,
      clock,
      realtimeStatus,
      presenceOf,
      syncDuo,
      markDuoSeen,
      markMomentsSeen,
      setDuoMuted,
      setDuoAfterDark,
      proposeDuoName,
      answerDuoName,
      setDuoBoard,
      unmatch,
      sendMessage,
      retryMessage,
      editMessage,
      deleteMessage,
      hideMessage,
      openConversation,
      readConversation,
      sendTyping,
      stopTyping,
      reactToScreening,
      isPartnerTyping,
      setStarter,
      reactToMessage,
      loadActivities,
      startActivity,
      refreshActivity,
      answerActivity,
      endActivity,
      revealRun,
      savePlan,
      nextMovieRound,
      chooseMovie,
      loadRooms,
      enterRoom,
      leaveRoom,
      mediaCommand,
      addToQueue,
      reactToTrack,
      reactToScene,
      setSubtitles,
      sendInvitation,
      respondToInvitation,
      seeInvitation,
      flags: social.flags,
      setFlag,
    }),
    [
      session,
      retrySession,
      completeSignIn,
      completeHumanVerification,
      completeIdVerification,
      onboardingComplete,
      currentUser,
      settings,
      plan,
      accountEmail,
      finishPlanStep,
      completeOnboarding,
      saveProfile,
      profilePhotos,
      saveProfilePhotos,
      updateSettings,
      logOut,
      clearThisDevice,
      deleteAccount,
      clearDeviceDuos,
      social,
      preferences,
      updatePreferences,
      likeQuota,
      refreshQuota,
      likeProfile,
      refreshMatches,
      blockProfile,
      unblockProfile,
      clock,
      deletedPartnerDuos,
      realtimeStatus,
      presenceOf,
      syncDuo,
      markDuoSeen,
      markMomentsSeen,
      setDuoMuted,
      setDuoAfterDark,
      proposeDuoName,
      answerDuoName,
      setDuoBoard,
      unmatch,
      sendMessage,
      retryMessage,
      editMessage,
      deleteMessage,
      hideMessage,
      openConversation,
      readConversation,
      sendTyping,
      stopTyping,
      reactToScreening,
      isPartnerTyping,
      setStarter,
      reactToMessage,
      loadActivities,
      startActivity,
      refreshActivity,
      answerActivity,
      endActivity,
      revealRun,
      savePlan,
      nextMovieRound,
      chooseMovie,
      loadRooms,
      enterRoom,
      leaveRoom,
      mediaCommand,
      addToQueue,
      reactToTrack,
      reactToScene,
      setSubtitles,
      sendInvitation,
      respondToInvitation,
      seeInvitation,
      setFlag,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
