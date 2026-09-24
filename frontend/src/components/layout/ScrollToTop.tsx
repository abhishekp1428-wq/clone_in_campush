import { useEffect, useRef } from "react";
import { useLocation, useNavigationType } from "react-router-dom";
import { scrollAppToTop } from "./appScroll";

const HASH_SCROLL_DELAY_MS = 50;

function decodeHashId(hash: string): string {
  const rawId = hash.slice(1);
  try {
    return decodeURIComponent(rawId);
  } catch {
    return rawId;
  }
}

/**
 * Starts each newly pushed page at the top (or at its #hash target).
 * Back/forward keeps position, and so does opening an overlay that only
 * changes the query string (e.g. `?view=` for a profile).
 */
export function ScrollToTop() {
  const { pathname, hash } = useLocation();
  const navigationType = useNavigationType();
  const lastPath = useRef(pathname);

  useEffect(() => {
    const samePage = lastPath.current === pathname;
    lastPath.current = pathname;
    if (navigationType === "POP") return;

    if (hash) {
      const id = decodeHashId(hash);
      const timer = window.setTimeout(() => {
        document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
      }, HASH_SCROLL_DELAY_MS);
      return () => window.clearTimeout(timer);
    }

    if (!samePage) scrollAppToTop();
  }, [pathname, hash, navigationType]);

  return null;
}
