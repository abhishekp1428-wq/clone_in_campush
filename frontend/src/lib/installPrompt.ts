// Chrome on Android offers to install the web app with one event, once, early in
// the page's life, usually before the landing page's chunk has arrived. So it's
// caught here, from main.tsx, and kept until someone taps Install.

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let deferred: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());

window.addEventListener("beforeinstallprompt", (event) => {
  // Keeps Chrome's own mini-bar away: the page offers this at the right moment.
  event.preventDefault();
  deferred = event as BeforeInstallPromptEvent;
  changed();
});

window.addEventListener("appinstalled", () => {
  deferred = null;
  changed();
});

/** Whether Chrome will install the web app with one tap right now. */
export const canPromptInstall = (): boolean => deferred !== null;

/** Tells `listener` when `canPromptInstall` changes. Returns the way to stop. */
export function onInstallPromptChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Shows Chrome's install dialog. True if it was accepted. A prompt can only be used once. */
export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false;
  const event = deferred;
  deferred = null;
  changed();
  await event.prompt();
  return (await event.userChoice).outcome === "accepted";
}
