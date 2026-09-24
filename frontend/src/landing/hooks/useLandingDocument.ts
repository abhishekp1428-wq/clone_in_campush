import { useReducedMotion } from "framer-motion";
import { useEffect } from "react";

/**
 * While the landing page is up, in-page links glide to their section (unless
 * reduced motion is on). The setting goes back to the app's own when the
 * visitor moves into it. (Pinch-zoom needs nothing here: the whole site
 * allows it.)
 */
export function useLandingDocument(): void {
  const reduce = useReducedMotion();

  useEffect(() => {
    const root = document.documentElement;
    const appScrollBehavior = root.style.scrollBehavior;
    if (!reduce) root.style.scrollBehavior = "smooth";
    return () => {
      root.style.scrollBehavior = appScrollBehavior;
    };
  }, [reduce]);
}
