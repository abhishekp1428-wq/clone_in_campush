// What each public page calls itself, for the browser tab, a shared link, and
// a search engine. The same file (src/config/pages.json) is read at build time
// by scripts/prerender.mjs, which writes these tags into a real HTML file per
// page, so a crawler that never runs JavaScript still reads the right ones.
// Here they are kept correct as the student moves between pages, which the
// build cannot do because no page is ever reloaded.
//
// Anything not listed there is an app screen or a wrong address. Neither
// belongs in a search result, so both say so and claim no canonical address.
import PAGES from "@/config/pages.json";

export const SITE = "https://campuscrush.cc";

export interface PageMeta {
  path: string;
  title: string;
  description: string;
  summary: string;
}

const BY_PATH = new Map((PAGES as PageMeta[]).map((page) => [page.path, page]));

/** The public page at `pathname`, or null for an app screen or a wrong address. */
export function metaFor(pathname: string): PageMeta | null {
  return BY_PATH.get(pathname) ?? null;
}

function meta(selector: string, create: () => HTMLMetaElement): HTMLMetaElement {
  return document.head.querySelector<HTMLMetaElement>(selector) ?? document.head.appendChild(create());
}

function named(name: string): HTMLMetaElement {
  return meta(`meta[name="${name}"]`, () =>
    Object.assign(document.createElement("meta"), { name }),
  );
}

function property(name: string): HTMLMetaElement {
  return meta(`meta[property="${name}"]`, () => {
    const tag = document.createElement("meta");
    tag.setAttribute("property", name);
    return tag;
  });
}

/** Points the tab, the link preview and the canonical address at `pathname`. */
export function applyPageMeta(pathname: string): void {
  const page = metaFor(pathname);
  const canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  const robots = document.head.querySelector<HTMLMetaElement>('meta[name="robots"]');

  if (page === null) {
    // The site's own name, so a stray tab is still recognisable.
    named("robots").content = "noindex";
    canonical?.remove();
    return;
  }

  const url = `${SITE}${page.path}`;
  document.title = page.title;
  named("description").content = page.description;
  property("og:title").content = page.title;
  property("og:description").content = page.description;
  property("og:url").content = url;
  robots?.remove();
  (
    canonical ??
    document.head.appendChild(Object.assign(document.createElement("link"), { rel: "canonical" }))
  ).href = url;
}
