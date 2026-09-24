/**
 * The element that scrolls page content when the app is shown in the
 * phone-width frame on wide screens. On phones the window scrolls instead.
 */
export const APP_SCROLL_ID = "app-scroll";

export function scrollAppToTop(): void {
  window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  document
    .getElementById(APP_SCROLL_ID)
    ?.scrollTo({ top: 0, left: 0, behavior: "instant" });
}
