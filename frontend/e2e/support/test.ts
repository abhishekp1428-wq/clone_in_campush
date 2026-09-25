// The `test` every spec uses: it fails the test on any browser console error or
// uncaught page error, so a broken screen can't pass just because its text showed.
// A spec that provokes an HTTP error on purpose (a wrong code → 422) declares it
// with `browserErrors.allowStatus(422)`; the browser logs those as errors too.
import { expect, test as base } from "@playwright/test";

interface BrowserErrors {
  allowStatus(status: number): void;
}

const FAILED_RESOURCE = /status of (\d{3})/;

export const test = base.extend<{ browserErrors: BrowserErrors }>({
  browserErrors: [
    async ({ page }, use) => {
      const allowed = new Set<number>();
      const errors: string[] = [];
      page.on("console", (message) => {
        if (message.type() !== "error") return;
        const status = FAILED_RESOURCE.exec(message.text())?.[1];
        if (status && allowed.has(Number(status))) return;
        errors.push(message.text());
      });
      page.on("pageerror", (error) => errors.push(error.message));
      await use({ allowStatus: (status) => allowed.add(status) });
      expect(errors, "browser console errors").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
