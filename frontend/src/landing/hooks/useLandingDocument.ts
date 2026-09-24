import { useReducedMotion } from "framer-motion";
import { useEffect } from "react";

/** A website's viewport: unlike the app's phone UI, visitors can zoom. */
const WEBSITE_VIEWPORT = "width=device-width, initial-scale=1, viewport-fit=cover";

/**
 * While the landing page is up, the document behaves like a website: pinch-zoom
 * works and in-page links glide (unless reduced motion is on). Both go back
 * to the app's settings when the visitor moves into the app.
 */
export function useLandingDocument(): void {
  const reduce = useReducedMotion();

  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
    const appViewport = meta?.content;
    if (meta) meta.content = WEBSITE_VIEWPORT;

    const root = document.documentElement;
    const appScrollBehavior = root.style.scrollBehavior;
    if (!reduce) root.style.scrollBehavior = "smooth";

    return () => {
      if (meta && appViewport !== undefined) meta.content = appViewport;
      root.style.scrollBehavior = appScrollBehavior;
    };
  }, [reduce]);
}
