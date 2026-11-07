import { MotionConfig } from "framer-motion";
import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, useLocation } from "react-router-dom";
import { MobileFrame } from "@/components/layout/MobileFrame";
import { canRunApp, isInstalledApp } from "@/lib/platform";
import { AppProvider } from "@/state/AppProvider";
import { useApp } from "@/state/useApp";
import { ROUTES } from "./routes";

// The app and the public site are separate chunks: people using the app never
// download the landing page, and a website visitor never downloads the app.
const AppScreens = lazy(() => import("./AppScreens"));
const LandingPage = lazy(() => import("@/landing/LandingPage"));
const WebReading = lazy(() => import("@/landing/WebReading"));
const AdminPortal = lazy(() => import("@/admin/AdminPortal"));

/** The reading pages that stay public on the website. */
const READING_PATHS: readonly string[] = [ROUTES.help, ROUTES.privacy, ROUTES.guidelines];

/**
 * Three surfaces share one router:
 * 1. The public website: the landing page and the reading pages, in any browser.
 * 2. Executive Portal (/admin): multi-role desktop C-suite workstation.
 * 3. The student social and dating app, which only runs installed on a phone.
 *    A browser never reaches it, so accounts can't be made or used on the website.
 *    The phone frame on a wide screen exists for developers on `npm run dev`.
 */
function Surface() {
  const { pathname } = useLocation();
  const { onboardingComplete, session } = useApp();

  if (pathname.startsWith("/admin")) {
    return (
      <Suspense
        fallback={
          <div className="flex min-h-screen items-center justify-center bg-[#0A0713] text-sm font-mono text-white/50">
            Initializing Executive Station...
          </div>
        }
      >
        <AdminPortal />
      </Suspense>
    );
  }

  if (!canRunApp()) {
    if (READING_PATHS.includes(pathname)) {
      return (
        <Suspense fallback={<div className="min-h-screen bg-background" />}>
          <WebReading />
        </Suspense>
      );
    }
    // A link into the app, opened in a browser: offer the install instead.
    if (pathname !== ROUTES.root) return <Navigate to={{ pathname: ROUTES.root, hash: "get" }} replace />;
    return (
      <Suspense fallback={<div className="min-h-screen bg-background" />}>
        <LandingPage />
      </Suspense>
    );
  }

  // Until the server says who is signed in, no screen can be chosen correctly.
  if (session.status === "loading") {
    return <div className="min-h-screen bg-background" aria-busy />;
  }
  // The installed app opens on the app itself: someone who installed it has
  // already been sold on it, and doesn't need the marketing page.
  if (pathname === ROUTES.root && !onboardingComplete && !isInstalledApp()) {
    return (
      <Suspense fallback={<div className="min-h-screen bg-background" />}>
        <LandingPage />
      </Suspense>
    );
  }
  return (
    // The frame is drawn at once; the screens arrive inside it.
    <MobileFrame>
      <Suspense fallback={null}>
        <AppScreens />
      </Suspense>
    </MobileFrame>
  );
}

export function App() {
  return (
    <AppProvider>
      {/* Every framer animation follows the OS "reduce motion" setting. */}
      <MotionConfig reducedMotion="user">
        {/* Route changes render as React transitions: time-sliced, so building
            the next screen never blocks an animation that's still running. */}
        <BrowserRouter>
          <Surface />
        </BrowserRouter>
      </MotionConfig>
    </AppProvider>
  );
}
