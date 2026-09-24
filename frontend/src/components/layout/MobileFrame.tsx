import type { ReactNode } from "react";
import { APP_SCROLL_ID } from "./appScroll";

/**
 * Campus Crush is a mobile-only product. On phones this renders the app full
 * screen. On anything wider than the largest supported phone (430px) it renders
 * the same mobile UI as a 375×667 phone screen centred on the page — see
 * `.mobile-frame` in index.css — instead of stretching into a desktop layout.
 */
export function MobileFrame({ children }: { children: ReactNode }) {
  return (
    <div className="mobile-canvas">
      <div className="mobile-frame">
        <div id={APP_SCROLL_ID} className="mobile-frame-scroll">
          {children}
        </div>
      </div>
    </div>
  );
}
