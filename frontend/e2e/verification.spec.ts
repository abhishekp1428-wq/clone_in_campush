// Phase 6 milestone: auth → college → liveness, against the real API, database,
// Redis and email. The API runs its local-development liveness provider (AWS
// Rekognition can't run locally); the server still creates, decides and
// records every check, and nothing but its decision lets a student in.
import { joinWithEmail, passHumanCheck, startHumanCheck } from "./support/auth";
import { expect, test } from "./support/test";

interface Verification {
  humanVerified: boolean;
  college: { slug: string } | null;
}

async function me(page: import("@playwright/test").Page): Promise<Verification> {
  return page.evaluate(async () => {
    const response = await fetch("/v1/me", { credentials: "include" });
    return (await response.json()) as Verification;
  });
}

test("onboarding stays closed until the server records a passed human check", async ({ page }) => {
  await joinWithEmail(page);
  expect(await me(page)).toMatchObject({ humanVerified: false, college: { slug: "mits-gwalior" } });

  // Straight to onboarding: sign-up takes them back to the check.
  await page.goto("/onboarding");
  await expect(page).toHaveURL(/\/signup$/);
  await expect(page.getByRole("heading", { name: "Your campus account is verified." })).toBeVisible();

  await passHumanCheck(page);
  expect(await me(page)).toMatchObject({ humanVerified: true });

  // The server remembers: a reload goes straight to onboarding, and sign-up is over.
  await page.reload();
  await expect(page.getByRole("button", { name: "Let's go" })).toBeVisible();
  await page.goto("/signup");
  await expect(page).toHaveURL(/\/onboarding$/);
});

test("a verified student can't start another check", async ({ page, browserErrors }) => {
  browserErrors.allowStatus(409); // the refusal, on purpose
  await joinWithEmail(page);
  await passHumanCheck(page);
  const second = await page.evaluate(async () => {
    const response = await fetch("/v1/verification/liveness/sessions", {
      method: "POST",
      credentials: "include",
    });
    return { status: response.status, body: (await response.json()) as { code: string } };
  });
  expect(second).toEqual({ status: 409, body: expect.objectContaining({ code: "already_human_verified" }) });
});

test("a refused camera explains how to allow it", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException("Permission denied", "NotAllowedError"));
  });
  await joinWithEmail(page);
  await startHumanCheck(page);
  await expect(page.getByText("We need your camera for this check.")).toBeVisible();
  expect(await me(page)).toMatchObject({ humanVerified: false });
});

test("on a small phone the intro scrolls and its button stays in reach", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await joinWithEmail(page);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Show us you're real" })).toBeVisible();
  // Taller than the screen, so it scrolls...
  const scrolls = await page.evaluate(() => {
    const scroller = document.scrollingElement;
    return scroller ? scroller.scrollHeight > window.innerHeight : false;
  });
  expect(scrolls).toBe(true);
  // ...and the button is on screen before any scrolling, and after it.
  const start = page.getByRole("button", { name: "Start the check" });
  await expect(start).toBeInViewport({ ratio: 1 });
  await page.mouse.wheel(0, 2000);
  await expect(start).toBeInViewport({ ratio: 1 });
});

test("the check is one full screen: nothing scrolls, and the way out is in reach", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await joinWithEmail(page);
  await startHumanCheck(page);
  const fits = await page.evaluate(() => {
    const scroller = document.scrollingElement;
    return scroller ? scroller.scrollHeight <= window.innerHeight : true;
  });
  expect(fits).toBe(true);
  await expect(page.getByRole("button", { name: "Start anyway" })).toBeInViewport({ timeout: 30_000 });
  await page.getByRole("button", { name: "Close the check" }).click();
  await expect(page.getByRole("heading", { name: "Show us you're real" })).toBeVisible();
});

test("no session is spent until the countdown", async ({ page }) => {
  const started: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith("/v1/verification/liveness/sessions")) {
      started.push(request.url());
    }
  });
  await joinWithEmail(page);
  await startHumanCheck(page);
  const startAnyway = page.getByRole("button", { name: "Start anyway" });
  await expect(startAnyway).toBeVisible({ timeout: 30_000 });
  expect(started).toHaveLength(0);
  await startAnyway.click();
  await expect(page.getByText("Local development check")).toBeVisible({ timeout: 30_000 });
  expect(started).toHaveLength(1);
});
