import { type ComponentType, lazy } from "react";

/** What to do, for each screen whose code couldn't be fetched, to ask for it again. */
const failedScreens = new Set<() => void>();

/**
 * Asks again for every screen whose code couldn't be fetched. The error screen's
 * Try again calls it just before it shows the screen once more.
 */
export function retryFailedScreens(): void {
  for (const askAgain of failedScreens) askAgain();
  failedScreens.clear();
}

/**
 * A screen whose code is fetched the first time it's opened. React's `lazy`
 * keeps a failed fetch for good, so a phone that lost its signal at the wrong
 * moment would stay on "Something didn't load right" however often it tried
 * again. After a failure the screen is a new `lazy` once `retryFailedScreens`
 * runs (and not before: swapping it as it fails would fetch again and again,
 * without ever letting the failure be seen).
 */
export function lazyScreen(load: () => Promise<{ default: ComponentType }>): ComponentType {
  let Screen = lazy(fetchScreen);

  function askAgain() {
    Screen = lazy(fetchScreen);
  }

  function fetchScreen() {
    return load().catch((error: unknown) => {
      failedScreens.add(askAgain);
      throw error;
    });
  }

  return function LazyScreen() {
    return <Screen />;
  };
}
