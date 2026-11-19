// The `test` every spec uses.
//
// * Hermetic: external images are answered with a local placeholder, and any
//   other external request is blocked (it then shows
//   up as a console error and fails the test). Students' own photos come from
//   the local object store, which is allowed like the API.
// * Strict: it fails the test on any browser console error or uncaught page
//   error, so a broken screen can't pass just because its text showed. A spec
//   that provokes an HTTP error on purpose (a wrong code → 422) declares it with
//   `browserErrors.allowStatus(422)`, and one that cuts the network on purpose
//   with `browserErrors.allowNetworkFailures()`; the browser logs those as errors too.
import { expect, test as base, type BrowserContext } from "@playwright/test";

interface BrowserErrors {
  allowStatus(status: number): void;
  allowNetworkFailures(): void;
}

const FAILED_RESOURCE = /status of (\d{3})/;
const NETWORK_FAILURE = /net::ERR_INTERNET_DISCONNECTED/;
const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//;
// The sign-up face guide's model and runtime, from Amazon's CDN. Blocked here
// like everything external, and optional by design: without them the guide
// stands aside and offers "Start anyway" (GetReady), which is what the
// sign-up specs then use. Only their failed loads are let through.
const OPTIONAL = /^https:\/\/cdn\.liveness\.rekognition\.amazonaws\.com\//;
// A 1×1 transparent PNG.
const PLACEHOLDER_IMAGE = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);

/** Keeps a browser context off the internet (see above). Other students' contexts use it too. */
export async function makeHermetic(context: BrowserContext): Promise<void> {
  await context.route(
    (url) => !LOCAL.test(url.href),
    (route) =>
      route.request().resourceType() === "image"
        ? route.fulfill({ status: 200, contentType: "image/png", body: PLACEHOLDER_IMAGE })
        : route.abort("blockedbyclient"),
  );
}

export const test = base.extend<{ browserErrors: BrowserErrors }>({
  context: async ({ context }, use) => {
    await makeHermetic(context);
    await use(context);
  },
  browserErrors: [
    async ({ page }, use) => {
      const allowed = new Set<number>();
      let networkFailuresAllowed = false;
      const errors: string[] = [];
      page.on("console", (message) => {
        if (message.type() !== "error") return;
        if (OPTIONAL.test(message.location().url)) return;
        const status = FAILED_RESOURCE.exec(message.text())?.[1];
        if (status && allowed.has(Number(status))) return;
        if (networkFailuresAllowed && NETWORK_FAILURE.test(message.text())) return;
        errors.push(message.text());
      });
      page.on("pageerror", (error) => errors.push(error.message));
      await use({
        allowStatus: (status) => allowed.add(status),
        allowNetworkFailures: () => {
          networkFailuresAllowed = true;
        },
      });
      expect(errors, "browser console errors").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
