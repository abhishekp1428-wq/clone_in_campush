// Phase 4–5 milestones: sign-in and college verification end to end against the
// real API, database, Redis and email (the API's outbox). No part of the path is stubbed.
import { expect, test } from "./support/test";
import {
  createProfile,
  enterCode,
  joinWithEmail,
  latestCode,
  mailFor,
  newStudentEmail,
  passHumanCheck,
} from "./support/auth";

test("a new student joins with an emailed code and stays signed in", async ({ page, context, browser }) => {
  await joinWithEmail(page);

  // The session is an HttpOnly cookie: the page's JavaScript can't read it.
  const cookie = (await context.cookies()).find((c) => c.name === "cc_session");
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Lax" });
  expect(await page.evaluate(() => document.cookie)).not.toContain("cc_session");

  // Reload: the server still knows them, so sign-up resumes after the email step.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Your campus account is verified." })).toBeVisible();
  await passHumanCheck(page);

  // Close the browser and come back: the persistent cookie restores the session.
  const saved = await context.storageState();
  await context.close();
  const reopened = await browser.newContext({ storageState: saved });
  const again = await reopened.newPage();
  await again.goto("/onboarding");
  await expect(again.getByRole("button", { name: "Let's go" })).toBeVisible();
  await reopened.close();
});

test("a wrong code says how many tries are left; the right one still works", async ({
  page,
  browserErrors,
}) => {
  browserErrors.allowStatus(422); // the wrong code, on purpose
  const email = newStudentEmail();
  await page.goto("/signup");
  await page.getByLabel("College email").fill(email);
  await page.getByRole("button", { name: "Verify" }).click();
  const code = await latestCode(email);

  const wrong = String((Number(code) + 1) % 1_000_000).padStart(6, "0");
  await enterCode(page, wrong);
  await expect(page.getByText("That code doesn't look right.")).toBeVisible();
  await expect(page.getByText("4 attempts left.")).toBeVisible();

  await enterCode(page, code);
  await expect(page.getByRole("heading", { name: "Your campus account is verified." })).toBeVisible();
});

test("an address outside the campus domains joins, but proves no college", async ({
  page,
  browserErrors,
}) => {
  // A student whose college hasn't issued them an address is no longer turned
  // away at the door: they get a code like anyone else, and which campus they
  // are at is settled afterwards, by a photo of their college ID.
  browserErrors.allowStatus(403); // the college lookup, on purpose
  const outsider = `e2e-${Date.now()}@gmail.com`;
  await page.goto("/signup");
  await page.getByLabel("College email").fill(outsider);
  const started = page.waitForResponse("**/v1/auth/email/start");
  await page.getByRole("button", { name: "Verify" }).click();

  expect((await started).status()).toBe(200);
  await enterCode(page, await latestCode(outsider));

  const membership = await page.evaluate(async () => {
    const response = await fetch("/v1/me/college", { credentials: "include" });
    return response.status;
  });
  expect(membership).toBe(403); // signed in, and waiting to be placed
});

test("joining records the college the email proved", async ({ page }) => {
  const email = await joinWithEmail(page);
  const membership = await page.evaluate(async () => {
    const response = await fetch("/v1/me/college", { credentials: "include" });
    return (await response.json()) as {
      college: { slug: string; name: string };
      verifiedEmail: string;
      method: string;
    };
  });
  expect(membership).toMatchObject({
    college: { slug: "mits-gwalior", name: "MITS Gwalior" },
    verifiedEmail: email,
    method: "email_otp",
  });
});

test("Google sign-in is hidden when the server hasn't enabled it", async ({ page }) => {
  await page.goto("/signup");
  await expect(page.getByLabel("College email")).toBeVisible();
  await expect(page.getByText("Continue with Google")).toHaveCount(0);
});

test("signed-out visitors can't open app screens", async ({ page }) => {
  for (const path of ["/discover", "/onboarding", "/settings"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/welcome$/);
  }
});

test("logging in with an address that has no account carries on into joining", async ({ page }) => {
  const email = newStudentEmail();
  await page.goto("/login");
  await page.getByLabel("College email").fill(email);
  await page.getByRole("button", { name: "Send code" }).click();
  await enterCode(page, await latestCode(email));

  await expect(page.getByRole("heading", { name: "No account for that email." })).toBeVisible();
  await page.getByRole("button", { name: "Join with this email" }).click();
  await expect(page.getByRole("heading", { name: "Your campus account is verified." })).toBeVisible();
});

test("a returning student logs in and gets their profile back; logging out ends the session", async ({
  page,
  context,
}) => {
  const email = await joinWithEmail(page);
  await passHumanCheck(page);
  // A finished profile on the server (the onboarding spec answers every question in the UI).
  await createProfile(page, `back${Date.now().toString(36).slice(-7)}`);

  await page.goto("/settings");
  const beforeLogout = (await context.cookies()).find((c) => c.name === "cc_session");
  await page.getByRole("button", { name: "Log out", exact: true }).click();
  await expect(page).toHaveURL(/\/welcome$/);

  // The old cookie no longer works anywhere: the server revoked the session.
  if (!beforeLogout) throw new Error("no session cookie before logout");
  await context.addCookies([beforeLogout]);
  await page.goto("/discover");
  await expect(page).toHaveURL(/\/welcome$/);

  // Log back in with a fresh code: straight to Discover, not onboarding.
  await context.clearCookies();
  await page.goto("/login");
  await page.getByLabel("College email").fill(email);
  const alreadySeen = (await mailFor(email)).length;
  await page.getByRole("button", { name: "Send code" }).click();
  await enterCode(page, await latestCode(email, alreadySeen));
  await expect(page).toHaveURL(/\/campus$/);
});

test("when the session cookie is gone, the app asks them to sign in again", async ({ page, context }) => {
  await joinWithEmail(page);
  await context.clearCookies();
  await page.goto("/onboarding");
  await expect(page).toHaveURL(/\/welcome$/);
});
