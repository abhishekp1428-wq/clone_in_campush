import { useEffect, type CSSProperties, type ReactNode } from "react";
import { useAfterFirstPaint } from "./hooks/useAfterFirstPaint";
import { useLandingDocument } from "./hooks/useLandingDocument";
import { usePreloadApp } from "./hooks/usePreloadApp";
import { CampusStory } from "./sections/CampusStory";
import { DiscoverStory } from "./sections/DiscoverStory";
import { DuoStory } from "./sections/DuoStory";
import { FinalCta } from "./sections/FinalCta";
import { Hero } from "./sections/Hero";
import { HowItWorks } from "./sections/HowItWorks";
import { LandingFooter } from "./sections/LandingFooter";
import { LandingNav } from "./sections/LandingNav";
import { MatchStory } from "./sections/MatchStory";
import { MomentsStory } from "./sections/MomentsStory";
import { Plans } from "./sections/Plans";
import { Safety } from "./sections/Safety";
import { SharedStory } from "./sections/SharedStory";

/**
 * A part of the page the browser doesn't lay out or paint until the visitor
 * nears it. On a phone that's most of the page — and it's also what keeps the
 * web fonts' arrival cheap, since only what's on screen gets re-set in them.
 * Until then it holds its rough height (`phone`, `wide`, in px); after that
 * the browser remembers the real one.
 */
function Later({ phone, wide, children }: { phone: number; wide: number; children: ReactNode }) {
  return (
    <div
      className="[content-visibility:auto] [contain-intrinsic-size:auto_var(--later-h)] lg:[contain-intrinsic-size:auto_var(--later-h-lg)]"
      style={{ "--later-h": `${phone}px`, "--later-h-lg": `${wide}px` } as CSSProperties}
    >
      {children}
    </div>
  );
}

/**
 * The public one-page site at `/` for visitors who haven't joined yet. It's a
 * full responsive website — outside the app's phone frame — and tells one
 * story: your campus → discover → what you share → match → Duo → moments →
 * how to join. Every button into the product goes to the app's own routes.
 */
export default function LandingPage({ preloadApp }: { preloadApp: () => Promise<unknown> }) {
  useLandingDocument();
  const intent = usePreloadApp(preloadApp);
  // The hero paints on its own; the rest of the page is built right after.
  const rest = useAfterFirstPaint();

  // A link to a section (/#plans) can only land once that section exists.
  useEffect(() => {
    if (!rest || !window.location.hash) return;
    document.getElementById(decodeURIComponent(window.location.hash.slice(1)))?.scrollIntoView({ behavior: "instant" });
  }, [rest]);

  return (
    <div className="min-h-screen overflow-x-clip bg-background text-foreground" {...intent}>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-[60] focus:rounded-full focus:bg-foreground focus:px-4 focus:py-2 focus:text-sm focus:text-background"
      >
        Skip to content
      </a>
      <LandingNav sectionsReady={rest} />
      <main id="main">
        <Hero />
        {/* Heights measured at 390px and 1440px wide. */}
        {rest && (
          <>
            <Later phone={1150} wide={1050}>
              <CampusStory />
            </Later>
            <Later phone={1350} wide={800}>
              <DiscoverStory />
            </Later>
            <Later phone={1270} wide={930}>
              <SharedStory />
            </Later>
            <Later phone={1010} wide={880}>
              <MatchStory />
            </Later>
            <Later phone={2210} wide={1840}>
              <DuoStory />
            </Later>
            <Later phone={890} wide={670}>
              <MomentsStory />
            </Later>
            <Later phone={1220} wide={1050}>
              <HowItWorks />
            </Later>
            <Later phone={1000} wide={720}>
              <Safety />
            </Later>
            <Later phone={1200} wide={930}>
              <Plans />
            </Later>
            <Later phone={640} wide={730}>
              <FinalCta />
            </Later>
          </>
        )}
      </main>
      {rest && (
        <Later phone={480} wide={360}>
          <LandingFooter />
        </Later>
      )}
    </div>
  );
}
