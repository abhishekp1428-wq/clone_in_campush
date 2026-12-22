import { Suspense, useEffect } from "react";
import { Outlet, Route, Routes, useLocation } from "react-router-dom";
import { InviteBanner } from "@/components/campus/InviteBanner";
import { AppShell } from "@/components/layout/AppShell";
import { ScrollToTop } from "@/components/layout/ScrollToTop";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";
import { crashDetail } from "@/lib/crashDetail";
import { whenIdle } from "@/lib/idle";
import { finishedStudentHere } from "@/services/storage";
import { Toaster } from "@/components/ui/toaster";
import Chats from "@/pages/Chats";
import Discover from "@/pages/Discover";
import Matches from "@/pages/Matches";
import NotFound from "@/pages/NotFound";
import Splash from "@/pages/Splash";
import { useApp } from "@/state/useApp";
import { lazyScreen, retryFailedScreens } from "./lazyScreen";
import { RequireHumanVerified } from "./RequireHumanVerified";
import { RequireOnboarding } from "./RequireOnboarding";
import { RequireSession } from "./RequireSession";
import { ROUTES } from "./routes";
import { ScreenLoading } from "./ScreenLoading";

// Discover, Matches and Chats are what the app is for, and Splash and NotFound
// are tiny: they arrive with the app. Every other screen is a chunk of its own,
// fetched the first time it's opened, so a phone on mobile data downloads what it
// shows rather than the whole app (the first-open budget: npm run check:bundle).
const About = lazyScreen(() => import("@/pages/About"));
const LoginScreen = lazyScreen(() => import("@/pages/auth/LoginScreen"));
const SignUpScreen = lazyScreen(() => import("@/pages/auth/SignUpScreen"));
const loadCampus = () => import("@/pages/Campus");
const Campus = lazyScreen(loadCampus);
const CampusGame = lazyScreen(() => import("@/pages/CampusGame"));
const CampusRaftRally = lazyScreen(() => import("@/pages/CampusRaftRally"));
const ChildSafety = lazyScreen(() => import("@/pages/ChildSafety"));
const DeleteAccount = lazyScreen(() => import("@/pages/DeleteAccount"));
const EditProfile = lazyScreen(() => import("@/pages/EditProfile"));
const Guidelines = lazyScreen(() => import("@/pages/Guidelines"));
const Help = lazyScreen(() => import("@/pages/Help"));
const Invite = lazyScreen(() => import("@/pages/Invite"));
const Notifications = lazyScreen(() => import("@/pages/Notifications"));
const Onboarding = lazyScreen(() => import("@/pages/Onboarding"));
const PlanPage = lazyScreen(() => import("@/pages/Plan"));
const Payments = lazyScreen(() => import("@/pages/Payments"));
const Preferences = lazyScreen(() => import("@/pages/Preferences"));
const Privacy = lazyScreen(() => import("@/pages/Privacy"));
const Refunds = lazyScreen(() => import("@/pages/Refunds"));
const Terms = lazyScreen(() => import("@/pages/Terms"));
const Contact = lazyScreen(() => import("@/pages/Contact"));
const Profile = lazyScreen(() => import("@/pages/Profile"));
const Settings = lazyScreen(() => import("@/pages/Settings"));
const Welcome = lazyScreen(() => import("@/pages/Welcome"));

// A Duo's screens, which most students open within a minute of the app: they
// are fetched when the app is idle, so the first tap into a Duo isn't slower.
const DUO_SCREENS = [
  () => import("@/pages/duo/DuoLayout"),
  () => import("@/pages/duo/DuoHome"),
  () => import("@/pages/duo/DuoChat"),
  () => import("@/pages/duo/DuoRoom"),
  () => import("@/pages/duo/DuoActivity"),
  () => import("@/pages/duo/DuoMoments"),
] as const;
const DuoLayout = lazyScreen(DUO_SCREENS[0]);
const DuoHome = lazyScreen(DUO_SCREENS[1]);
const DuoChat = lazyScreen(DUO_SCREENS[2]);
const DuoRoom = lazyScreen(DUO_SCREENS[3]);
const DuoActivity = lazyScreen(DUO_SCREENS[4]);
const DuoMoments = lazyScreen(DUO_SCREENS[5]);

/** How long the app may stay busy before the Duo's screens are fetched anyway. */
const DUO_PRELOAD_WITHIN_MS = 4_000;

/** The Duo's screens, one after another so they never crowd what's on screen. */
async function preloadDuoScreens() {
  for (const load of DUO_SCREENS) await load().catch(() => undefined);
}

// The screen this address opens starts arriving with the app's own code, while the
// server says who is signed in, instead of after it: the app opens on Campus, and a
// link or a notification can open a Duo (its screens come all at once, being asked for now).
// Only on a phone whose last session was a finished student's: a first visit goes to
// sign-up, where these would only compete with the face check for the connection.
const { pathname } = window.location;
if (finishedStudentHere()) {
  if (pathname === ROUTES.root || pathname === ROUTES.campus) void loadCampus().catch(() => undefined);
  if (pathname.startsWith("/duo/")) for (const load of DUO_SCREENS) void load().catch(() => undefined);
}

/** Fetches the Duo's screens when a signed-in student's app is idle. */
function PreloadDuoScreens() {
  const signedIn = useApp().session.status === "signedIn";
  useEffect(
    () => (signedIn ? whenIdle(() => void preloadDuoScreens(), DUO_PRELOAD_WITHIN_MS) : undefined),
    [signedIn],
  );
  return null;
}

/** Signed-in screens: a Campus game invitation can arrive on any of them. */
function WithInvites() {
  return (
    <>
      <InviteBanner />
      <Outlet />
    </>
  );
}

function AppRoutes() {
  return (
    <Suspense fallback={<ScreenLoading />}>
      <Routes>
        {/*
          Known issue, kept as-is: React Router ranks the `index` route below above
          this one for "/", so "/" shows Discover (or redirects to /welcome) and
          Splash never renders. See ARCHITECTURE.md → Known issues.
        */}
        <Route path={ROUTES.root} element={<Splash />} />
        <Route path={ROUTES.welcome} element={<Welcome />} />
        <Route path={ROUTES.login} element={<LoginScreen />} />
        <Route path={ROUTES.signup} element={<SignUpScreen />} />
        {/* Reading pages anyone can open, signed in or not. */}
        <Route path={ROUTES.help} element={<Help />} />
        <Route path={ROUTES.privacy} element={<Privacy />} />
        <Route path={ROUTES.guidelines} element={<Guidelines />} />
        <Route path={ROUTES.terms} element={<Terms />} />
        <Route path={ROUTES.refunds} element={<Refunds />} />
        <Route path={ROUTES.contact} element={<Contact />} />
        <Route path={ROUTES.about} element={<About />} />
        <Route path={ROUTES.childSafety} element={<ChildSafety />} />
        <Route path={ROUTES.deleteAccount} element={<DeleteAccount />} />
        {/* Everything below needs a server session. */}
        <Route element={<RequireSession />}>
          {/* ...and a passed human check (sign-up resumes at it otherwise). */}
          <Route element={<RequireHumanVerified />}>
            <Route path={ROUTES.onboarding} element={<Onboarding />} />
            <Route element={<RequireOnboarding />}>
              <Route element={<WithInvites />}>
                {/* The five tabs (and Profile's sub-pages) share the bottom navigation. */}
                <Route element={<AppShell />}>
                  <Route index element={<Campus />} />
                  <Route path={ROUTES.discover} element={<Discover />} />
                  <Route path={ROUTES.matches} element={<Matches />} />
                  <Route path={ROUTES.campus} element={<Campus />} />
                  <Route path={ROUTES.chats} element={<Chats />} />
                  <Route path={ROUTES.profile} element={<Profile />} />
                  <Route path={ROUTES.editProfile} element={<EditProfile />} />
                  <Route path={ROUTES.settings} element={<Settings />} />
                  <Route path={ROUTES.preferences} element={<Preferences />} />
                  <Route path={ROUTES.plan} element={<PlanPage />} />
                  <Route path={ROUTES.payments} element={<Payments />} />
                  <Route path={ROUTES.invite} element={<Invite />} />
                  <Route
                    path={ROUTES.notifications}
                    element={<Notifications />}
                  />
                </Route>
                {/* A Duo is entered from a match; it has no tab of its own. */}
                <Route path={ROUTES.duo} element={<DuoLayout />}>
                  <Route index element={<DuoHome />} />
                  <Route path="chat" element={<DuoChat />} />
                  <Route path="moments" element={<DuoMoments />} />
                  <Route path="room/:room" element={<DuoRoom />} />
                  <Route path="play/:activity" element={<DuoActivity />} />
                </Route>
                {/* A Campus game is full screen, like a Duo activity. */}
                <Route path={ROUTES.campusGame} element={<CampusGame />} />
                <Route path={ROUTES.raftRally} element={<CampusRaftRally />} />
              </Route>
            </Route>
          </Route>
        </Route>
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
}

/**
 * If a screen crashes (e.g. unexpected stored data), recover without losing the
 * app.
 *
 * Clearing the stored Duos is a repair for one kind of crash, so it is offered
 * inside a Duo and nowhere else: on sign-up it was both useless and alarming,
 * since it implies the student broke something they have never even seen.
 */
function ScreenErrorFallback({
  reset,
  error,
  inDuo,
}: {
  reset: () => void;
  error: Error | null;
  inDuo: boolean;
}) {
  const { clearDeviceDuos } = useApp();
  const detail = crashDetail(error);
  // A screen that couldn't be fetched is fetched again, rather than failing for good.
  const tryAgain = () => {
    retryFailedScreens();
    reset();
  };
  return (
    <div className="flex min-h-app flex-col items-center justify-center px-8 text-center">
      <p className="font-display text-2xl">Something didn't load right.</p>
      <p className="mt-2 max-w-xs text-sm text-muted-foreground">
        {inDuo
          ? "Try again. If it keeps happening, clearing the Duos saved on this device usually fixes it."
          : "Try again. If it keeps happening, close Campus Crush and open it once more."}
      </p>
      <div className="mt-6 flex w-full max-w-xs flex-col gap-2">
        <button
          type="button"
          onClick={tryAgain}
          className="min-h-12 rounded-full bg-primary text-sm font-semibold text-ink"
        >
          Try again
        </button>
        {inDuo && (
          <button
            type="button"
            onClick={() => {
              clearDeviceDuos();
              tryAgain();
            }}
            className="min-h-12 rounded-full text-sm font-semibold ring-1 ring-border"
          >
            Clear this device's Duos
          </button>
        )}
      </div>
      {detail && (
        <p className="mt-7 max-w-xs wrap-break-word text-[0.7rem] leading-relaxed text-muted-foreground">
          If it keeps happening, send us this: {detail}
        </p>
      )}
    </div>
  );
}

/**
 * Every screen of the app, inside the phone frame. It's a chunk of its own, so
 * a visitor on the landing page doesn't download the app before they need it.
 */
export default function AppScreens() {
  const location = useLocation();
  return (
    <>
      <ScrollToTop />
      <PreloadDuoScreens />
      <ErrorBoundary
        resetKey={location.pathname}
        fallback={(reset, error) => (
          <ScreenErrorFallback
            reset={reset}
            error={error}
            inDuo={location.pathname.startsWith("/duo/")}
          />
        )}
      >
        <AppRoutes />
      </ErrorBoundary>
      <Toaster />
    </>
  );
}
