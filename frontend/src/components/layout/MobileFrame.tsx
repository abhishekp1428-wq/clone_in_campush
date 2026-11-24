import type { ReactNode } from "react";
import { Logo } from "@/components/brand/Logo";
import { APP_SCROLL_ID } from "./appScroll";
import { StatusBarScrim } from "./StatusBarScrim";

/**
 * Campus Crush is a phone product. On phones this renders the app full screen.
 * On anything wider than the largest supported phone (430px) it renders the same
 * mobile UI as a phone screen on the board, see `.mobile-frame` in index.css,
 * instead of stretching into a desktop layout. A laptop gets a note beside it.
 */
export function MobileFrame({ children }: { children: ReactNode }) {
  return (
    <div className="mobile-canvas">
      <aside className="frame-aside text-foreground">
        <Logo markClass="h-10 w-10" />
        <p className="mt-7 font-display text-[3rem] leading-[1.05]">Better in your hand.</p>
        <p className="mt-4 text-[1.15rem] leading-snug text-muted-foreground">
          Campus Crush is made for your phone. Open this page there, or carry on here.
        </p>
      </aside>
      <div className="mobile-frame">
        <div id={APP_SCROLL_ID} className="mobile-frame-scroll">
          {/* Every screen of the app, so none scrolls its words up under the clock. The Duo lays its own colour over it. */}
          <StatusBarScrim />
          {children}
        </div>
      </div>
    </div>
  );
}
