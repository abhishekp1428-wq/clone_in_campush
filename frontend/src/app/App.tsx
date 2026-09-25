import { MotionConfig } from "framer-motion";
import { lazy, Suspense } from "react";
import { BrowserRouter, useLocation } from "react-router-dom";
import { MobileFrame } from "@/components/layout/MobileFrame";
import { AppProvider } from "@/state/AppProvider";
import { useApp } from "@/state/useApp";
import { ROUTES } from "./routes";

// The app and the public site are separate chunks: people using the app never
// download the landing page, and a visitor on the landing page doesn't wait for
// the app. The landing page fetches the app in the background once it's up.
const loadAppScreens = () => import("./AppScreens");
const AppScreens = lazy(loadAppScreens);
const LandingPage = lazy(() => import("@/landing/LandingPage"));

/**
 * Two surfaces share one router. Someone who hasn't joined yet and opens the
 * site root gets the public landing page — a full-width website, loaded on
 * demand. Everything else is the app, inside its phone frame.
 */
function Surface() {
  const { pathname } = useLocation();
  const { onboardingComplete, session } = useApp();

  // Until the server says who is signed in, no screen can be chosen correctly.
  if (session.status === "loading") {
    return <div className="min-h-screen bg-background" aria-busy />;
  }
  if (pathname === ROUTES.root && !onboardingComplete) {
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
        <BrowserRouter future={{ v7_startTransition: true }}>
          <Surface />
        </BrowserRouter>
      </MotionConfig>
    </AppProvider>
  );
}
