import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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

  async function payOn(userAgent: string) {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(userAgent);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url.endsWith("/confirm") ? reply(200, { ...VIEW, state: "paid", checkout: null }) : reply(200, VIEW),
      ),
    );
    await openPage();
    await vi.waitFor(() => expect(text()).toContain("Simulate a successful payment"));
    const pay = [...document.querySelectorAll("button")].find((b) =>
      b.textContent?.includes("successful"),
    );
    pay?.click();
    await vi.waitFor(() => expect(text()).toContain("Payment confirmed"));
  }

  it("confirms a (simulated) payment and tells an Android student to switch back", async () => {
    await payOn("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36");
    // No link: Chrome would only open the website with it, not the app.
    expect(document.querySelector("a")).toBeNull();
    expect(text()).toContain("Switch back to Campus Crush.");
  });

  it("on an iPhone, sends the student back to the app by hand, never to the website", async () => {
    await payOn(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1",
    );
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
