import { beforeEach, describe, expect, it } from "vitest";
import { ROUTES } from "@/app/routes";
import PAGES from "@/config/pages.json";
import { applyPageMeta, metaFor, SITE } from "./pageMeta";

const head = () => document.head;
const content = (selector: string) => head().querySelector(selector)?.getAttribute("content");

beforeEach(() => {
  head().innerHTML = "";
  document.title = "";
});

describe("what each page calls itself", () => {
  it("covers every page a browser can open, so none is left with the wrong title", () => {
    // App.tsx keeps this list: a browser only ever renders these addresses.
    const web = [
      ROUTES.root,
      ROUTES.help,
      ROUTES.privacy,
      ROUTES.guidelines,
      ROUTES.terms,
      ROUTES.refunds,
      ROUTES.contact,
      ROUTES.about,
      ROUTES.childSafety,
      ROUTES.deleteAccount,
    ];
    expect(new Set(PAGES.map((page) => page.path))).toEqual(new Set(web));
  });

  it("gives every page its own title and description", () => {
    const titles = PAGES.map((page) => page.title);
    const descriptions = PAGES.map((page) => page.description);
    expect(new Set(titles).size).toBe(PAGES.length);
    expect(new Set(descriptions).size).toBe(PAGES.length);
    for (const page of PAGES) {
      expect(page.title.length).toBeLessThanOrEqual(70); // a search result cuts it off
      expect(page.description.length).toBeGreaterThan(50);
      expect(page.description.length).toBeLessThanOrEqual(165);
      expect(page.summary.length).toBeGreaterThan(60); // read when scripts don't run
    }
  });

  it("points the tab, the preview and the canonical address at the page itself", () => {
    applyPageMeta("/refunds");
    expect(document.title).toBe("Cancellation and refunds · Campus Crush");
    expect(content('meta[name="description"]')).toContain("one payment");
    expect(content('meta[property="og:url"]')).toBe(`${SITE}/refunds`);
    expect(head().querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe(
      `${SITE}/refunds`,
    );
    expect(head().querySelector('meta[name="robots"]')).toBeNull();
  });

  it("replaces the tags rather than stacking a second set on every move", () => {
    applyPageMeta("/terms");
    applyPageMeta("/contact");
    expect(head().querySelectorAll('link[rel="canonical"]')).toHaveLength(1);
    expect(head().querySelectorAll('meta[property="og:url"]')).toHaveLength(1);
    expect(content('meta[property="og:url"]')).toBe(`${SITE}/contact`);
  });

  it("keeps app screens and wrong addresses out of search results", () => {
    for (const path of ["/discover", "/matches", "/nonsense", "/privacy/extra"]) {
      head().innerHTML = "";
      applyPageMeta(path);
      expect(metaFor(path), path).toBeNull();
      expect(content('meta[name="robots"]'), path).toBe("noindex");
      // A 404 or an app screen is not the home page, so it claims no address.
      expect(head().querySelector('link[rel="canonical"]'), path).toBeNull();
    }
  });

  it("drops the noindex again when a real page follows", () => {
    applyPageMeta("/discover");
    applyPageMeta("/help");
    expect(head().querySelector('meta[name="robots"]')).toBeNull();
    expect(document.title).toBe("Help and FAQs · Campus Crush");
  });
});
