import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { STORAGE_KEYS, readStoredJson } from "@/services/storage";
import { reloadForNewBuild } from "./reloadForNewBuild";

const reload = vi.fn();
const fetchMock = vi.fn<typeof fetch>();

const RUNNING = "/assets/main-OLD.js";
const NEW = "/assets/main-NEW.js";

/** The site's front page, as the server sends it: its entry script among the preloads. */
const site = (entry: string | null) =>
  new Response(
    `<!doctype html><html><head>${entry ? `<script type="module" crossorigin src="${entry}"></script>` : ""}` +
      `<link rel="modulepreload" crossorigin href="/assets/react-X.js"></head><body></body></html>`,
    { status: 200, headers: { "Content-Type": "text/html" } },
  );

beforeEach(() => {
  window.localStorage.clear();
  document.head.innerHTML = `<script type="module" crossorigin src="${RUNNING}"></script>`;
  vi.stubGlobal("location", { ...window.location, reload });
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockImplementation(async () => site(NEW));
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
});
afterEach(() => {
  reload.mockReset();
  fetchMock.mockReset();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("a file the app asked for and couldn't get", () => {
  it("reloads the app, once, when the site is now a different build, and remembers when", async () => {
    await reloadForNewBuild();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(typeof readStoredJson(STORAGE_KEYS.reloadedForNewBuildAt)).toBe("number");
  });

  it("looks at the front page itself, not at what the browser remembers of it", async () => {
    await reloadForNewBuild();
    expect(fetchMock).toHaveBeenCalledWith("/", { cache: "no-store" });
  });

  it("leaves the screen alone when the build is the same: it was a fetch that failed, not a deploy", async () => {
    fetchMock.mockImplementation(async () => site(RUNNING));
    await reloadForNewBuild();
    expect(reload).not.toHaveBeenCalled();
    expect(readStoredJson(STORAGE_KEYS.reloadedForNewBuildAt)).toBeUndefined();
  });

  it("leaves the screen alone when the front page can't be read", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    await reloadForNewBuild();
    expect(reload).not.toHaveBeenCalled();
  });

  it("leaves the screen alone when the server answers with an error", async () => {
    fetchMock.mockImplementation(async () => new Response("busy", { status: 503 }));
    await reloadForNewBuild();
    expect(reload).not.toHaveBeenCalled();
  });

  it("leaves the screen alone when what came back isn't the app's page (a sign-in page on a shared network)", async () => {
    fetchMock.mockImplementation(async () => site(null));
    await reloadForNewBuild();
    expect(reload).not.toHaveBeenCalled();
  });

  it("asks once for failures that arrive together", async () => {
    await Promise.all([reloadForNewBuild(), reloadForNewBuild(), reloadForNewBuild()]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("is not reloaded again straight away, and doesn't ask the server again either", async () => {
    await reloadForNewBuild();
    await reloadForNewBuild();
    await reloadForNewBuild();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("is reloaded for a later deploy, once the minute is up", async () => {
    vi.useFakeTimers();
    await reloadForNewBuild();
    vi.advanceTimersByTime(59_000);
    await reloadForNewBuild();
    expect(reload).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(2_000);
    await reloadForNewBuild();
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it("is not reloaded when it can't be remembered, since that could loop", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    await reloadForNewBuild();
    expect(reload).not.toHaveBeenCalled();
  });

  it("is not reloaded offline, where the screen offers Try again instead", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await reloadForNewBuild();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });
});
