import { MotionConfig } from "framer-motion";
import { lazy, Suspense } from "react";
import { BrowserRouter, useLocation } from "react-router-dom";
import { MobileFrame } from "@/components/layout/MobileFrame";
import { isNativeApp } from "@/lib/platform";
import { AppProvider } from "@/state/AppProvider";
import { useApp } from "@/state/useApp";
import { ROUTES } from "./routes";

// The app and the public site are separate chunks: people using the app never
// download the landing page, and a visitor on the landing page doesn't wait for
// the app. The landing page fetches the app in the background once it's up.
const loadAppScreens = () => import("./AppScreens");
const AppScreens = lazy(loadAppScreens);
const LandingPage = lazy(() => import("@/landing/LandingPage"));
const AdminPortal = lazy(() => import("@/admin/AdminPortal"));

/**
 * Three surfaces share one router:
 * 1. Public Landing page: full-width marketing website.
 * 2. Executive Portal (/admin): multi-role desktop C-suite workstation.
 * 3. Student Dating App: high-fidelity phone frame interface.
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

  // Until the server says who is signed in, no screen can be chosen correctly.
  if (session.status === "loading") {
    return <div className="min-h-screen bg-background" aria-busy />;
  }
  // The installed app opens on the app itself: someone who installed it has
  // already been sold on it, and doesn't need the marketing page.
  if (pathname === ROUTES.root && !onboardingComplete && !isNativeApp()) {
    return (
      <Suspense fallback={<div className="min-h-screen bg-background" />}>
        <LandingPage preloadApp={loadAppScreens} />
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
