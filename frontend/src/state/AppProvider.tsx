import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { DEFAULT_PREFERENCES } from "@/config/discovery";
import {
  choiceQuestion,
  pickChoiceQuestions,
  pickGuessMeQuestions,
  type ChoiceGameKind,
} from "@/lib/activities";
import { stableHash } from "@/lib/hash";
import { whenIdle } from "@/lib/idle";
import { UNKNOWN_PRESENCE } from "@/lib/duo";
import { userProfileFrom } from "@/lib/onboarding";
import {
  authService,
  chatService,
  duoPartnerService,
  discoveryService,
  duoService,
  duoSync,
  likesService,
  mediaService,
  profileCache,
  profileService,
  realtime,
  resetConfessionsDemo,
  settingsService,
  type RealtimeStatus,
  type OwnProfile,
  type ProfileChanges,
} from "@/services";
import { describeError, isApiError, onUnauthorized } from "@/services/api";
import { toMessage } from "@/services/chat/HttpChatService";
import {
  isMember,
  type MemberUser,
  type SessionUser,
  type SignInResult,
} from "@/services/auth/AuthService";
import { forgetGoogleSelection } from "@/services/google/googleIdentity";
import { removeAllStudentData, removeRetiredStorage } from "@/services/storage";
import type {
  ActivityKind,
  AppSettings,
  Choice,
  ChoiceRound,
  ConversationStarter,
  DiscoveryPreferences,
  DiscoveryProfile,
  Duo,
  DuoEvent,
  DuoId,
  DuoPresence,
  DuoRoomId,
  GuessMeRound,
  HangoutPicks,
  Message,
  MessageReactionEmoji,
  MoviePickRound,
  MusicReactionEmoji,
  LikeQuota,
  ProfileId,
  ProfilePhoto,
} from "@/types";
import { AppContext, type AppContextValue, type SessionState } from "./app-context";
import * as activities from "./duo/activities";
import * as rooms from "./duo/rooms";
import {
  initialAppState,
  loadAppState,
  saveAppState,
  type PersistedAppState,
} from "./persistence";
import {
  applyBlock,
  applyDue,
  applyMarkMomentsSeen,
  applyMarkSeen,
  applyMute,
  applySetStarter,
  applyUnmatch,
  withServerDuo,
  findDuo,
  momentEvents,
  nextDueAt,
  resetSocialState,
  updateDuo,
  updateDuoWith,
  withConversation,
  withMessageReaction,
  withMessageStatus,
  withoutMessage,
  withPartnerRead,
  withPendingMessage,
  withServerMessages,
  withUnreadFromThem,
  withViewerRead,
  type SocialFlags,
  type SocialState,
} from "./social";

/** Small slack so a timer never fires a hair before its event is due. */
const TIMER_SLACK_MS = 30;
/** Longest a save may wait for idle time. */
const SAVE_WITHIN_MS = 400;
/** After your first activity together, the partner invites you somewhere this much later. */
const PARTNER_INVITE_MS = 9_000;
/** How long a "later" partner takes to react or respond to anything. */
const LATER_MS = 15_000;
/** "Seen" reaches the server at most this often per Duo (the device shows it at once). */
const SEEN_SYNC_MS = 4_000;
/** "typing…" stays up this long after the other person last typed. */
const PARTNER_TYPING_MS = 6_000;

function duoProfile(state: SocialState, duoId: DuoId): DiscoveryProfile | undefined {
  const duo = findDuo(state, duoId);
  return duo ? profileCache.get(duo.profileId) : undefined;
}

/** `duo:activity_started` for a run the viewer just began. */
const started = (duoId: DuoId, kind: ActivityKind) => (runId: string, now: number): DuoEvent[] => [
  { type: "duo:activity_started", duoId, who: "me", kind, runId, at: now },
];

/** `duo:activity_response` for an answer the viewer just locked in. */
const locked = (duoId: DuoId, kind: ActivityKind) => (runId: string, now: number): DuoEvent[] => [
  { type: "duo:activity_response", duoId, who: "me", kind, runId, at: now },
];

/** A partner's reaction delay: a moment for live partners, a while for "later" ones. */
function reactionDelay(profile: DiscoveryProfile, seed: string, live: readonly [number, number]): number {
  if (duoPartnerService.pace(profile) === "later") return LATER_MS;
  return live[0] + (stableHash(`${profile.id}:${seed}`) % (live[1] - live[0] + 1));
}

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
 * social.ts and state/duo/ as pure functions; this provider owns the clock that
 * drives simulated partners and publishes every Duo event on DuoSync.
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

  // Simulated partners: apply whatever is due, then sleep until the next event.
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    const now = Date.now();
    const due = applyDue(socialRef.current, now);
    commit(due.state, due.events);
    const next = nextDueAt(socialRef.current, now);
    if (next === null) return;
    const timer = window.setTimeout(
      () => setClock(Date.now()),
      next - now + TIMER_SLACK_MS,
    );
    return () => window.clearTimeout(timer);
  }, [social, clock, commit]);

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
      setOwnProfile(profile);
      setPreferences(DEFAULT_PREFERENCES);
      if (!user) profileCache.clear();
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
   * Who may use the app, and with which profile. Only verified college members
   * get a session: an account from before college verification existed is
   * signed out (signing in again verifies its college). A student who has
   * passed the live check has their profile fetched (null before onboarding).
   * Rejects if the profile can't be fetched.
   */
  const admit = useCallback(
    async (user: SessionUser | null, signal?: AbortSignal): Promise<boolean | null> => {
      if (user && !isMember(user)) {
        authService.logOut().catch(() => undefined);
        enterSession(null, null);
        return null;
      }
      const profile =
        user?.humanVerified && user.profileComplete ? await profileService.getOwnProfile() : null;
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
    authService
      .currentSession(controller.signal)
      .then((user) => admit(user, controller.signal))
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

  /** Read receipts are the server's (they decide what the other person is told); the rest stay here until Phase 18. */
  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    const before = settingsRef.current;
    setSettings((current) => ({ ...current, ...patch }));
    if (patch.readReceipts !== undefined && patch.readReceipts !== before.readReceipts) {
      settingsService.update({ readReceipts: patch.readReceipts }).catch(() => {
        setSettings((current) => ({ ...current, readReceipts: before.readReceipts }));
      });
    }
  }, []);


  /** Developer tool: signs out and erases every student's data on this device. */
  const clearThisDevice = useCallback(async () => {
    await authService.logOut();
    forgetGoogleSelection();
    pendingSave.current = null;
    removeAllStudentData();
    resetConfessionsDemo();
    enterSession(null, null);
  }, [enterSession]);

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
        if (!cancelled) setSettings((current) => ({ ...current, readReceipts: saved.readReceipts }));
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
  const periodEnd = likeQuota?.periodEnd ?? null;
  useEffect(() => {
    if (periodEnd === null) return;
    const wait = Math.min(Math.max(periodEnd - Date.now() + 1_000, 1_000), 86_400_000);
    const timer = window.setTimeout(() => setQuotaAttempt((n) => n + 1), wait);
    return () => window.clearTimeout(timer);
  }, [periodEnd]);

  /**
   * The server's Duos are this device's: each has its Duo here (under the server's
   * id, with the student's seen and mute state), and Duos the server no longer has
   * open end here.
   */
  const refreshMatches = useCallback(async () => {
    const asked = Date.now();
    const matches = await likesService.matches();
    const current = new Set<DuoId>();
    let state = socialRef.current;
    for (const match of matches) {
      profileCache.remember(match.card.profile);
      current.add(match.matchId);
      state = withServerDuo(state, {
        duoId: match.matchId,
        profileId: match.card.profile.id,
        createdAt: match.createdAt,
        me: match.me,
      });
      state = withConversation(state, match.matchId, match.conversation);
    }
    const now = Date.now();
    for (const duo of state.duos) {
      // A Duo made while the list was on its way (a like that just matched) isn't in it yet.
      if (duo.status === "active" && duo.createdAt < asked && !current.has(duo.id)) {
        state = applyUnmatch(state, duo.id, now);
      }
    }
    commit(state);
  }, [commit]);
  useEffect(() => {
    if (profileLoaded) refreshMatches().catch(() => undefined);
  }, [profileLoaded, owner, refreshMatches]);

  const likeProfile = useCallback(
    async (profile: DiscoveryProfile) => {
      const result = await likesService.like(profile.id);
      setLikeQuota(result.quota);
      if (result.outcome === "matched" && result.matchId) {
        profileCache.remember(profile);
        commit(
          withServerDuo(socialRef.current, {
            duoId: result.matchId,
            profileId: profile.id,
            createdAt: Date.now(),
            me: null,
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

  /**
   * Runs a Duo transition with the partner's profile at hand. After anything
   * that finishes an activity, the partner may invite the viewer somewhere.
   */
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
      const result = updateDuoWith(state, duoId, (duo) => {
        const next = update(duo, partner, now);
        return {
          duo: rooms.maybeScheduleInvite(
            next.duo,
            duoPartnerService.inviteRoom(partner),
            now,
            PARTNER_INVITE_MS,
          ),
          value: next.value,
        };
      });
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
        });
        commit(withConversation(state, duoId, snapshot.conversation));
      } catch (error) {
        if (!isApiError(error)) throw error;
        if (error.status === 410) commit(applyUnmatch(socialRef.current, duoId, Date.now()));
        else if (error.status === 404) await refreshMatches().catch(() => undefined);
        // Offline or a server problem: the Duo stays as this device has it.
      }
    },
    [commit, refreshMatches],
  );

  const markDuoSeen = useCallback(
    (duoId: DuoId) => {
      const now = Date.now();
      const partner = duoProfile(socialRef.current, duoId);
      let next = applyMarkSeen(socialRef.current, duoId, now);
      // Opening the Duo is also when the partner might invite you somewhere,
      // once the two of you have done something together.
      if (partner) {
        next = updateDuo(next, duoId, (duo) =>
          rooms.maybeScheduleInvite(duo, duoPartnerService.inviteRoom(partner), now, PARTNER_INVITE_MS),
        );
      }
      commit(next);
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

  const setTyping = useCallback((duoId: DuoId, typing: boolean) => {
    window.clearTimeout(typingTimers.current.get(duoId));
    typingTimers.current.delete(duoId);
    if (typing) {
      typingTimers.current.set(
        duoId,
        window.setTimeout(() => setTyping(duoId, false), PARTNER_TYPING_MS),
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

  /** The chat opened (or the app came back online): the newest messages, or what's new since. */
  const openConversation = useCallback(
    async (duoId: DuoId) => {
      const duo = findDuo(socialRef.current, duoId);
      const loaded = duo?.messages.reduce((latest, m) => Math.max(latest, m.seq ?? 0), 0) ?? 0;
      const page = await chatService.page(
        duoId,
        loadedChats.current.has(duoId) && loaded > 0 ? { after: loaded } : {},
      );
      loadedChats.current.add(duoId);
      commit(withServerMessages(socialRef.current, duoId, page.messages, page.partnerReadUpTo));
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

  const isPartnerTyping = useCallback((duoId: DuoId) => typingIn.has(duoId), [typingIn]);

  // ---------------------------------------------------------- activities

  const startChoiceGame = useCallback(
    (duoId: DuoId, kind: ChoiceGameKind) =>
      withPartner(
        duoId,
        (duo, _partner, now) => {
          const played = new Set(
            duo.runs.flatMap((run) => (run.kind === kind ? run.questionIds : [])),
          );
          const result = activities.startChoice(duo, kind, pickChoiceQuestions(kind, duo.id, played), now);
          return { duo: result.duo, value: result.runId };
        },
        started(duoId, kind),
      ),
    [withPartner],
  );

  const answerChoiceGame = useCallback(
    (duoId: DuoId, kind: ChoiceGameKind, runId: string, questionId: string, mine: Choice) => {
      const question = choiceQuestion(kind, questionId);
      if (!question) return null;
      return withPartner(duoId, (duo, partner, now) => {
        const round: ChoiceRound = { questionId, mine, theirs: duoPartnerService.choice(partner, question) };
        return { duo: activities.answerChoice(duo, kind, runId, round, partner.name, now), value: round };
      });
    },
    [withPartner],
  );

  const startTwoTruths = useCallback(
    (duoId: DuoId) =>
      withPartner(
        duoId,
        (duo, partner, now) => {
          const result = activities.startTwoTruths(duo, duoPartnerService.twoTruths(partner), now);
          return { duo: result.duo, value: result.runId };
        },
        started(duoId, "two_truths"),
      ),
    [withPartner],
  );

  const guessTwoTruths = useCallback(
    (duoId: DuoId, runId: string, guess: number) =>
      onDuo(duoId, (duo, partner, now) => activities.guessTwoTruths(duo, runId, guess, partner.name, now)),
    [onDuo],
  );

  const startGuessMe = useCallback(
    (duoId: DuoId) =>
      withPartner(
        duoId,
        (duo, _partner, now) => {
          const played = new Set(duo.runs.flatMap((run) => (run.kind === "guess_me" ? run.questionIds : [])));
          const result = activities.startGuessMe(duo, pickGuessMeQuestions(duo.id, played), now);
          return { duo: result.duo, value: result.runId };
        },
        started(duoId, "guess_me"),
      ),
    [withPartner],
  );

  const answerGuessMe = useCallback(
    (duoId: DuoId, runId: string, round: GuessMeRound) =>
      onDuo(duoId, (duo, partner, now) => activities.answerGuessMe(duo, runId, round, partner.name, now)),
    [onDuo],
  );

  const lockOurQuestion = useCallback(
    (duoId: DuoId, questionId: string, answer: string) =>
      withPartner(
        duoId,
        (duo, partner, now) => {
          const result = activities.lockOurQuestion(
            duo,
            questionId,
            answer,
            duoPartnerService.ourQuestionAnswer(partner, questionId),
            now,
          );
          return { duo: result.duo, value: result.runId };
        },
        locked(duoId, "our_questions"),
      ),
    [withPartner],
  );

  const lockCampusMemory = useCallback(
    (duoId: DuoId, promptId: string, answer: string) =>
      withPartner(
        duoId,
        (duo, partner, now) => {
          const result = activities.lockCampusMemory(
            duo,
            promptId,
            answer,
            duoPartnerService.campusMemoryAnswer(partner, promptId),
            now,
          );
          return { duo: result.duo, value: result.runId };
        },
        locked(duoId, "campus_memory"),
      ),
    [withPartner],
  );

  const lockHangout = useCallback(
    (duoId: DuoId, picks: HangoutPicks) =>
      withPartner(
        duoId,
        (duo, partner, now) => {
          const result = activities.lockHangout(duo, picks, duoPartnerService.hangoutPicks(partner), now);
          return { duo: result.duo, value: result.runId };
        },
        locked(duoId, "first_hangout"),
      ),
    [withPartner],
  );

  const lockBingo = useCallback(
    (duoId: DuoId, marks: string[]) =>
      withPartner(
        duoId,
        (duo, partner, now) => {
          const result = activities.lockBingo(duo, marks, duoPartnerService.bingoMarks(partner), now);
          return { duo: result.duo, value: result.runId };
        },
        locked(duoId, "campus_bingo"),
      ),
    [withPartner],
  );

  const lockSongSwap = useCallback(
    (duoId: DuoId, trackId: string) =>
      withPartner(
        duoId,
        (duo, partner, now) => {
          const queued = duo.music.queue.map((item) => item.trackId);
          const pick = duoPartnerService.songFor(partner, viewerRef.current, [...queued, trackId]);
          const result = activities.lockSongSwap(duo, trackId, pick, now);
          return { duo: result.duo, value: result.runId };
        },
        locked(duoId, "song_swap"),
      ),
    [withPartner],
  );

  const revealRun = useCallback(
    (duoId: DuoId, runId: string) => {
      const kind = findDuo(socialRef.current, duoId)?.runs.find((run) => run.id === runId)?.kind;
      onDuo(
        duoId,
        (duo, partner, now) => activities.reveal(duo, runId, now, partner.name),
        kind ? [{ type: "duo:activity_completed", duoId, kind, runId, at: Date.now() }] : [],
      );
    },
    [onDuo],
  );

  const savePlan = useCallback(
    (duoId: DuoId, runId: string) => onDuo(duoId, (duo) => activities.savePlan(duo, runId)),
    [onDuo],
  );

  const pickMovie = useCallback(
    (duoId: DuoId, optionIds: string[], mine: string) =>
      withPartner(duoId, (duo, partner, now) => {
        const round: MoviePickRound = { optionIds, mine, theirs: duoPartnerService.moviePick(partner, optionIds) };
        const result = activities.addMoviePickRound(duo, round, now);
        return { duo: result.duo, value: { runId: result.runId, round } };
      }),
    [withPartner],
  );

  const chooseMovie = useCallback(
    (duoId: DuoId, runId: string, movieId: string, together: boolean) =>
      onDuo(duoId, (duo, _partner, now) => activities.chooseMovie(duo, runId, movieId, together, now)),
    [onDuo],
  );

  const clearMovie = useCallback(
    (duoId: DuoId) => onDuo(duoId, (duo) => rooms.clearMovie(duo)),
    [onDuo],
  );

  // --------------------------------------------------------------- rooms

  /** The viewer is in a room: recorded here, and told to the other person (presence). */
  const enterRoom = useCallback(
    (duoId: DuoId, room: DuoRoomId) => {
      realtime.enterRoom(duoId, room);
      onDuo(
        duoId,
        (duo, partner, now) => {
          let next = rooms.enterRoom(duo, room, now);
          if (room === "music") {
            next = rooms.ensureQueue(next, duoPartnerService.queueReply(partner, []), now);
          }
          return next;
        },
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

  const playQueueItem = useCallback(
    (duoId: DuoId, itemId: string) => onDuo(duoId, (duo) => rooms.playQueueItem(duo, itemId)),
    [onDuo],
  );

  const addToQueue = useCallback(
    (duoId: DuoId, trackId: string) =>
      onDuo(duoId, (duo, partner, now) => {
        const queued = [...duo.music.queue.map((item) => item.trackId), trackId];
        const back = duoPartnerService.queueReply(partner, queued);
        return rooms.addToQueue(
          duo,
          trackId,
          now,
          back ? { trackId: back, inMs: reactionDelay(partner, `queue:${trackId}`, [2200, 3200]) } : null,
        );
      }),
    [onDuo],
  );

  const reactToTrack = useCallback(
    (duoId: DuoId, trackId: string, emoji: MusicReactionEmoji) => {
      const now = Date.now();
      onDuo(
        duoId,
        (duo, partner) => {
          const theirs = duoPartnerService.trackReaction(partner, trackId);
          return rooms.reactToTrack(
            duo,
            trackId,
            emoji,
            now,
            theirs ? { emoji: theirs, inMs: reactionDelay(partner, `react:${trackId}`, [1200, 2200]) } : null,
          );
        },
        [{ type: "duo:reaction_added", duoId, who: "me", target: { kind: "track", trackId }, emoji, at: now }],
      );
    },
    [onDuo],
  );

  const saveMusicPosition = useCallback(
    (duoId: DuoId, positionMs: number) =>
      commit(updateDuo(socialRef.current, duoId, (duo) => rooms.saveMusicPosition(duo, positionMs))),
    [commit],
  );

  /** The viewer played or paused (the other person follows along once Phase 15 syncs playback). */
  const mediaChanged = useCallback(
    (duoId: DuoId, media: "music" | "movie", playing: boolean) => {
      duoSync.publish({
        type: playing ? "duo:media_play" : "duo:media_pause",
        duoId,
        who: "me",
        media,
        at: Date.now(),
      });
    },
    [],
  );

  // ------------------------------------------------------------ realtime

  // The live connection belongs to a verified student (it needs a college and the
  // live check), and ends with the session.
  const liveAllowed = session.status === "signedIn" && session.user.humanVerified;
  useEffect(() => realtime.onStatus(setRealtimeStatus), []);
  useEffect(() => {
    if (!liveAllowed) return;
    realtime.start();
    realtime.setVisible(document.visibilityState === "visible");
    const onVisibility = () => realtime.setVisible(document.visibilityState === "visible");
    const onOnline = () => realtime.retryNow();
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
              for (const duoId of loadedChats.current) openConversation(duoId).catch(() => undefined);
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
            commit(withPartnerRead(socialRef.current, event.duoId, event.upToSeq));
            return;
          case "message:removed":
            commit(withoutMessage(socialRef.current, event.duoId, event.messageId));
            return;
          case "typing":
            setTyping(event.duoId, true);
            return;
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
          case "presence:update":
            setPresence((current) => ({
              ...current,
              [event.duoId]: { state: event.state, room: event.room },
            }));
            return;
          case "session:revoked":
            if (sessionRef.current.status === "signedIn") enterSession(null, null);
            return;
          default:
            return;
        }
      }),
    [commit, refreshMatches, enterSession, openConversation, setTyping],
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

  const saveMoviePosition = useCallback(
    (duoId: DuoId, positionMs: number) =>
      commit(updateDuo(socialRef.current, duoId, (duo) => rooms.saveMoviePosition(duo, positionMs))),
    [commit],
  );

  const setSubtitles = useCallback(
    (duoId: DuoId, on: boolean) => commit(updateDuo(socialRef.current, duoId, (duo) => rooms.setSubtitles(duo, on))),
    [commit],
  );

  const discussScene = useCallback(
    (duoId: DuoId, movieId: string) => {
      const now = Date.now();
      onDuo(duoId, (duo) => rooms.discussScene(duo, movieId, now), [
        { type: "duo:reaction_added", duoId, who: "me", target: { kind: "scene", movieId }, emoji: "💬", at: now },
      ]);
    },
    [onDuo],
  );

  // ---------------------------------------------------------- invitations

  const sendInvitation = useCallback(
    (duoId: DuoId, room: DuoRoomId, activity: ActivityKind | null) =>
      withPartner(
        duoId,
        (duo, partner, now) => {
          const live = duoPartnerService.pace(partner) === "live";
          const result = rooms.sendInvitation(duo, room, activity, now, {
            accept: duoPartnerService.acceptsInvitation(partner, room),
            seenInMs: live ? 700 : 4_000,
            respondInMs: live ? duoPartnerService.thinkingMs(partner, `invite:${room}`) + 700 : LATER_MS,
          });
          return { duo: result.duo, value: result.invitationId };
        },
        (invitationId, now) => [
          { type: "duo:invitation", duoId, who: "me", invitationId, room, status: "sent", at: now },
        ],
      ),
    [withPartner],
  );

  const respondToInvitation = useCallback(
    (duoId: DuoId, invitationId: string, accept: boolean) => {
      const invitation = findDuo(socialRef.current, duoId)?.invitations.find((inv) => inv.id === invitationId);
      const now = Date.now();
      onDuo(
        duoId,
        (duo) => rooms.respondToInvitation(duo, invitationId, accept, now),
        invitation
          ? [
              {
                type: "duo:invitation",
                duoId,
                who: "me",
                invitationId,
                room: invitation.room,
                status: accept ? "accepted" : "declined",
                at: now,
              },
            ]
          : [],
      );
    },
    [onDuo],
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
      clearDeviceDuos,
      preferences,
      updatePreferences,
      likeQuota,
      likeProfile,
      refreshMatches,
      blockProfile,
      unblockProfile,
      duos: social.duos,
      clock,
      realtimeStatus,
      presenceOf,
      syncDuo,
      markDuoSeen,
      markMomentsSeen,
      setDuoMuted,
      unmatch,
      sendMessage,
      retryMessage,
      openConversation,
      readConversation,
      sendTyping,
      isPartnerTyping,
      setStarter,
      reactToMessage,
      startChoiceGame,
      answerChoiceGame,
      startTwoTruths,
      guessTwoTruths,
      startGuessMe,
      answerGuessMe,
      lockOurQuestion,
      lockCampusMemory,
      lockHangout,
      lockBingo,
      lockSongSwap,
      revealRun,
      savePlan,
      pickMovie,
      chooseMovie,
      clearMovie,
      enterRoom,
      leaveRoom,
      playQueueItem,
      addToQueue,
      reactToTrack,
      saveMusicPosition,
      mediaChanged,
      saveMoviePosition,
      setSubtitles,
      discussScene,
      sendInvitation,
      respondToInvitation,
      flags: social.flags,
      setFlag,
    }),
    [
      session,
      retrySession,
      completeSignIn,
      completeHumanVerification,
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
      clearDeviceDuos,
      social,
      preferences,
      updatePreferences,
      likeQuota,
      likeProfile,
      refreshMatches,
      blockProfile,
      unblockProfile,
      clock,
      realtimeStatus,
      presenceOf,
      syncDuo,
      markDuoSeen,
      markMomentsSeen,
      setDuoMuted,
      unmatch,
      sendMessage,
      retryMessage,
      openConversation,
      readConversation,
      sendTyping,
      isPartnerTyping,
      setStarter,
      reactToMessage,
      startChoiceGame,
      answerChoiceGame,
      startTwoTruths,
      guessTwoTruths,
      startGuessMe,
      answerGuessMe,
      lockOurQuestion,
      lockCampusMemory,
      lockHangout,
      lockBingo,
      lockSongSwap,
      revealRun,
      savePlan,
      pickMovie,
      chooseMovie,
      clearMovie,
      enterRoom,
      leaveRoom,
      playQueueItem,
      addToQueue,
      reactToTrack,
      saveMusicPosition,
      mediaChanged,
      saveMoviePosition,
      setSubtitles,
      discussScene,
      sendInvitation,
      respondToInvitation,
      setFlag,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
