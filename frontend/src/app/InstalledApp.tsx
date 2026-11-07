import { lazy, Suspense } from "react";
import { useLocation } from "react-router-dom";
import { MobileFrame } from "@/components/layout/MobileFrame";
import { isInstalledApp } from "@/lib/platform";
import { AppProvider } from "@/state/AppProvider";
import { useApp } from "@/state/useApp";
import { ROUTES } from "./routes";

const AppScreens = lazy(() => import("./AppScreens"));
const LandingPage = lazy(() => import("@/landing/LandingPage"));

/**
 * The student app: its state, its session and its screens. Only a phone that
 * installed it (or `npm run dev`) loads this chunk, so the website never pays for
 * the app's code or asks the server who is signed in.
 */
export default function InstalledApp() {
  return (
    <AppProvider>
      <AppSurface />
    </AppProvider>
  );
}

function AppSurface() {
  const { pathname } = useLocation();
  const { onboardingComplete, session } = useApp();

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
