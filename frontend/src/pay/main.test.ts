import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { androidAppLink } from "./appLink";

const TOKEN = "a".repeat(43);

const VIEW = {
  state: "ready",
  name: "Crush",
  amount: 4900,
  currency: "INR",
  accountHint: "25…@mitsgwl.ac.in",
  expiresAt: new Date(Date.now() + 30 * 60_000).toISOString(),
  checkout: { keyId: "rzp_test_x", razorpayOrderId: "order_1", simulated: true },
};

function reply(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function openPage(hash = `#t=${TOKEN}`) {
  window.history.replaceState(null, "", `/pay.html${hash}`);
  document.body.innerHTML = '<main id="pay"></main>';
  vi.resetModules();
  await import("./main");
}

const text = () => document.getElementById("pay")?.textContent ?? "";

const ANDROID_CHROME =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36";
const IPHONE_SAFARI =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";

beforeEach(() => sessionStorage.clear());
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the payment page", () => {
  it("shows what is being paid for and whose account, and takes the key out of the address", async () => {
    const fetchMock = vi.fn(async () => reply(200, VIEW));
    vi.stubGlobal("fetch", fetchMock);
    await openPage();
    await vi.waitFor(() => expect(text()).toContain("₹49"));
    expect(text()).toContain("Crush");
    expect(text()).toContain("25…@mitsgwl.ac.in");
    expect(window.location.hash).toBe("");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/v1/payments/handoff/view");
    expect(JSON.parse(String(init.body))).toEqual({ token: TOKEN });
    // The key goes in the body only: never in an address, a cookie or a Referer.
    expect(init.credentials).toBe("omit");
    expect(init.referrerPolicy).toBe("no-referrer");
  });

  async function payOn(userAgent: string, hash = `#t=${TOKEN}`) {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(userAgent);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url.endsWith("/confirm") ? reply(200, { ...VIEW, state: "paid", checkout: null }) : reply(200, VIEW),
      ),
    );
    await openPage(hash);
    await vi.waitFor(() => expect(text()).toContain("Simulate a successful payment"));
    const pay = [...document.querySelectorAll("button")].find((b) =>
      b.textContent?.includes("successful"),
    );
    pay?.click();
    await vi.waitFor(() => expect(text()).toContain("Payment confirmed"));
  }

  it("confirms a (simulated) payment and offers a button back to the Android app that opened it", async () => {
    await payOn(ANDROID_CHROME, `#t=${TOKEN}&app=android`);
    const back = document.querySelector("a");
    expect(back?.textContent).toBe("Open Campus Crush");
    expect(back?.getAttribute("href")).toBe(androidAppLink(window.location));
    expect(text()).toContain("You can close this page.");
    // The app's mark leaves the address with the key.
    expect(window.location.hash).toBe("");
  });

  it("still offers the button after the page is reloaded", async () => {
    await payOn(ANDROID_CHROME, `#t=${TOKEN}&app=android`);
    // Reloaded: the key and the mark come from this tab's storage, and the order is paid.
    vi.stubGlobal("fetch", vi.fn(async () => reply(200, { ...VIEW, state: "paid", checkout: null })));
    await openPage("");
    await vi.waitFor(() => expect(text()).toContain("Payment confirmed"));
    expect(document.querySelector("a")?.textContent).toBe("Open Campus Crush");
  });

  it("tells a student whose Android app is older than 1.8 to switch back by hand", async () => {
    // No mark: that app can't be opened by a link, so Chrome would only open the website.
    await payOn(ANDROID_CHROME);
    expect(document.querySelector("a")).toBeNull();
    expect(text()).toContain("Switch back to Campus Crush.");
  });

  it("on an iPhone, sends the student back to the app by hand, never to the website", async () => {
    // Even if a link carried the mark: there is no Android app here to open.
    await payOn(IPHONE_SAFARI, `#t=${TOKEN}&app=android`);
    expect(document.querySelector("a")).toBeNull();
    expect(text()).toContain("Switch back to Campus Crush.");
  });

  it("tells the student not to pay again while their bank is confirming", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url.endsWith("/confirm") ? reply(409, { code: "payment_processing" }) : reply(200, VIEW),
      ),
    );
    await openPage();
    await vi.waitFor(() => expect(text()).toContain("Simulate"));
    [...document.querySelectorAll("button")].find((b) => b.textContent?.includes("successful"))?.click();
    await vi.waitFor(() => expect(text()).toContain("don't need to pay again"));
  });

  it("says a link that isn't valid can't be used", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply(404, { code: "payment_link_not_found" })));
    await openPage();
    await vi.waitFor(() => expect(text()).toContain("isn't valid"));
  });

  it("never runs inside an app", async () => {
    const fetchMock = vi.fn(async () => reply(200, VIEW));
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(
      "Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 CampusCrush/8",
    );
    await openPage();
    await vi.waitFor(() => expect(text()).toContain("Open this in your browser"));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("asks for nothing without a key", async () => {
    const fetchMock = vi.fn(async () => reply(200, VIEW));
    vi.stubGlobal("fetch", fetchMock);
    await openPage("");
    await vi.waitFor(() => expect(text()).toContain("isn't complete"));
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
