import { Outlet, Route, Routes, useLocation } from "react-router-dom";
import { InviteBanner } from "@/components/campus/InviteBanner";
import { AppShell } from "@/components/layout/AppShell";
import { ScrollToTop } from "@/components/layout/ScrollToTop";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";
import { crashDetail } from "@/lib/crashDetail";
import { Toaster } from "@/components/ui/toaster";
import LoginScreen from "@/pages/auth/LoginScreen";
import SignUpScreen from "@/pages/auth/SignUpScreen";
import Campus from "@/pages/Campus";
import CampusGame from "@/pages/CampusGame";
import Chats from "@/pages/Chats";
import Discover from "@/pages/Discover";
import GameRoom from "@/pages/GameRoom";
import Games from "@/pages/Games";
import Music from "@/pages/Music";
import DuoActivity from "@/pages/duo/DuoActivity";
import DuoChat from "@/pages/duo/DuoChat";
import DuoHome from "@/pages/duo/DuoHome";
import DuoLayout from "@/pages/duo/DuoLayout";
import DuoMoments from "@/pages/duo/DuoMoments";
import DuoRoom from "@/pages/duo/DuoRoom";
import EditProfile from "@/pages/EditProfile";
import Guidelines from "@/pages/Guidelines";
import Help from "@/pages/Help";
import Invite from "@/pages/Invite";
import Matches from "@/pages/Matches";
import NotFound from "@/pages/NotFound";
import Notifications from "@/pages/Notifications";
import Onboarding from "@/pages/Onboarding";
import PlanPage from "@/pages/Plan";
import Payments from "@/pages/Payments";
import Preferences from "@/pages/Preferences";
import Privacy from "@/pages/Privacy";
import Refunds from "@/pages/Refunds";
import Terms from "@/pages/Terms";
import Contact from "@/pages/Contact";
import Profile from "@/pages/Profile";
import Settings from "@/pages/Settings";
import Splash from "@/pages/Splash";
import Welcome from "@/pages/Welcome";
import { useApp } from "@/state/useApp";
import { RequireHumanVerified } from "./RequireHumanVerified";
import { RequireOnboarding } from "./RequireOnboarding";
import { RequireSession } from "./RequireSession";
import { ROUTES } from "./routes";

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
                <Route path={ROUTES.games} element={<Games />} />
                <Route path={ROUTES.music} element={<Music />} />
                <Route path={ROUTES.musicJoin} element={<Music />} />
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
              <Route path={ROUTES.gameRoom} element={<GameRoom />} />
            </Route>
          </Route>
        </Route>
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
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
          onClick={reset}
          className="min-h-12 rounded-full bg-primary text-sm font-semibold text-ink"
        >
          Try again
        </button>
        {inDuo && (
          <button
            type="button"
            onClick={() => {
              clearDeviceDuos();
              reset();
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
