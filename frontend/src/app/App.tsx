import { MotionConfig } from "framer-motion";
import { lazy, Suspense, useEffect } from "react";
import { BrowserRouter, Navigate, useLocation } from "react-router-dom";
import { applyPageMeta } from "@/lib/pageMeta";
import { canRunApp } from "@/lib/platform";
import { ROUTES } from "./routes";

// The app and the public site are separate chunks: people using the app never
// download the landing page, and a website visitor never downloads the app (its
// state, its session check, or its screens).
const loadInstalledApp = () => import("./InstalledApp");
const InstalledApp = lazy(loadInstalledApp);
const LandingPage = lazy(() => import("@/landing/LandingPage"));
const WebReading = lazy(() => import("@/landing/WebReading"));
const AdminPortal = lazy(() => import("@/admin/AdminPortal"));

// Where the app runs, its shell and its screens download side by side from the
// start, rather than one waiting for the other.
if (canRunApp()) {
  void loadInstalledApp();
  void import("./AppScreens");
}

/** The reading pages that stay public on the website. */
const READING_PATHS: readonly string[] = [
  ROUTES.help,
  ROUTES.privacy,
  ROUTES.guidelines,
  ROUTES.terms,
  ROUTES.refunds,
  ROUTES.contact,
  ROUTES.about,
  ROUTES.childSafety,
  ROUTES.deleteAccount,
];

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

  // The build wrote the right title into each public page's own file
  // (scripts/prerender.mjs); moving between them never reloads, so they are
  // kept right here too.
  useEffect(() => applyPageMeta(pathname), [pathname]);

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

  return (
    <Suspense fallback={<div className="min-h-screen bg-background" aria-busy />}>
      <InstalledApp />
    </Suspense>
  );
}

export function App() {
  return (
    // Every framer animation follows the OS "reduce motion" setting.
    <MotionConfig reducedMotion="user">
      {/* Route changes render as React transitions: time-sliced, so building
          the next screen never blocks an animation that's still running. */}
      <BrowserRouter>
        <Surface />
      </BrowserRouter>
    </MotionConfig>
  );
}
