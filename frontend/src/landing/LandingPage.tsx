import { useEffect, type CSSProperties, type ReactNode } from "react";
import { GetAppProvider } from "./components/GetApp";
import { useOpenGetApp } from "./components/getAppContext";
import { SheetOver } from "./components/Stack";
import { StickyJoin } from "./components/StickyJoin";
import { useAfterFirstPaint } from "./hooks/useAfterFirstPaint";
import { useLandingDocument } from "./hooks/useLandingDocument";
import { CampusWall } from "./sections/CampusWall";
import { Faq } from "./sections/Faq";
import { FinalCta } from "./sections/FinalCta";
import { Hero } from "./sections/Hero";
import { HowToJoin } from "./sections/HowToJoin";
import { LandingFooter } from "./sections/LandingFooter";
import { LandingNav } from "./sections/LandingNav";
import { Mutual } from "./sections/Mutual";
import { Plans } from "./sections/Plans";
import { Ritual } from "./sections/Ritual";
import { Rooms } from "./sections/Rooms";
import { Safety } from "./sections/Safety";
import { Shared } from "./sections/Shared";
import { Why } from "./sections/Why";

/**
 * A part of the page the browser doesn't lay out or paint until the visitor
 * nears it. On a phone that's most of the page, and it also keeps the web fonts'
 * arrival cheap, since only what's on screen gets re-set in them. Until then it
 * holds its rough height (`phone`, `wide`, in px); after that the browser
 * remembers the real one.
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
 * full responsive website, and the only thing a browser can do here is read it
 * and install the app: accounts live inside the app. It tells one story:
 * a social and dating app for one campus: try the swipe, why campus-only changes things, what you share, it's mutual,
 * what a Duo gives you, the rest of the app, how to join, safety, price. Every
 * button into the product opens the install sheet.
 */
export default function LandingPage() {
  return (
    <GetAppProvider>
      <Page />
    </GetAppProvider>
  );
}

function Page() {
  useLandingDocument();
  const openGetApp = useOpenGetApp();
  // The hero paints on its own; the rest of the page is built right after.
  const rest = useAfterFirstPaint();

  // A link to a section (/#plans) can only land once that section exists. The
  // address can also change while the page is open (a shared /#get link, Back
  // and Forward), so it's followed then too.
  useEffect(() => {
    if (!rest) return undefined;
    const follow = () => {
      if (!window.location.hash) return;
      if (window.location.hash === "#get") {
        openGetApp();
        return;
      }
      document.getElementById(decodeURIComponent(window.location.hash.slice(1)))?.scrollIntoView({ behavior: "instant" });
    };
    follow();
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, [openGetApp, rest]);

  return (
    <div className="relative min-h-screen overflow-x-clip bg-background text-foreground">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-[60] focus:rounded-full focus:bg-foreground focus:px-4 focus:py-2 focus:text-background"
      >
        Skip to content
      </a>
      <LandingNav sectionsReady={rest} />
      <main id="main">
        <Hero
          next={
            rest ? (
              <SheetOver>
                <Later phone={1000} wide={935}>
                  <Why />
                </Later>
              </SheetOver>
            ) : null
          }
        />
        {/* Heights measured at 390px and 1440px wide. */}
        {rest && (
          <>
            <Later phone={940} wide={780}>
              <Shared />
            </Later>
            {/* Not in `Later`: it's measured against the scroll position as it arrives. */}
            <Mutual />
            <Later phone={830} wide={1255}>
              <Rooms />
            </Later>
            <Later phone={1060} wide={750}>
              <Ritual />
            </Later>
            <Later phone={1695} wide={1275}>
              <CampusWall />
            </Later>
            <Later phone={910} wide={780}>
              <HowToJoin />
            </Later>
            <Later phone={1105} wide={920}>
              <Safety />
            </Later>
            <Later phone={1600} wide={1155}>
              <Plans />
            </Later>
            <Faq />
            <SheetOver>
              <FinalCta />
            </SheetOver>
          </>
        )}
      </main>
      {rest && (
        <Later phone={655} wide={400}>
          <LandingFooter />
        </Later>
      )}
      {rest && <StickyJoin />}
    </div>
  );
}
