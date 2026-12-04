// The Phase 1–10 cross-phase regression: one student's whole journey through
// the real stack, from the landing page to spending a like, including an empty
// campus, filters, a network failure and its retry, a reload and a reopened
// browser. The other specs cover each phase's edges; this proves the phases
// still work together.
import type { Page } from "@playwright/test";
import { enterCode, latestCode, passHumanCheck } from "./support/auth";
import { answerFirstThree, answerTheRest, chooseFreePlan, uniqueHandle } from "./support/onboarding";
import { apiStudent, campusEmail } from "./support/students";
import { expect, test } from "./support/test";

/** The journey's own campus (added by the E2E server): empty until the spec adds people. */
const CAMPUS = "e2e-journey.ac.in";

const topCard = (page: Page) => page.getByLabel(/Why you're seeing them:/).first();
const likesLeft = (page: Page, label: string) =>
  page.getByRole("button", { name: label, exact: true });

async function openDiscover(page: Page) {
  await page.goto("/discover");
  await expect(page.getByRole("heading", { name: "Discover" })).toBeVisible();
}

/** The name on the top card ("Bob Kapoor, 22. …"). */
async function topName(page: Page): Promise<string> {
  const label = (await topCard(page).getAttribute("aria-label")) ?? "";
  const name = /^([^,]+),/.exec(label)?.[1];
  if (!name) throw new Error(`no name in the card's label: ${label}`);
  return name;
}

test("landing → sign-up → verification → onboarding → photos → Discover → filters → pass → like → quota", async ({
  page,
  context,
  browser,
  browserErrors,
}) => {
  test.setTimeout(240_000);

  // Landing → sign-up with a campus email (a real emailed code).
  // The website offers the install; the sign-up itself runs in the app (and on
  // `npm run dev`, which is what this suite drives).
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Get the app" }).first()).toBeVisible();
  await page.goto("/signup");
  const email = campusEmail(CAMPUS);
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(page.getByRole("heading", { name: "Check your inbox." })).toBeVisible();
  await enterCode(page, await latestCode(email));
  await expect(page.getByRole("heading", { name: "Your campus account is verified." })).toBeVisible();

  // Liveness, the 16 questions with two uploaded photos, and the plan step.
  await passHumanCheck(page);
  await answerFirstThree(page, uniqueHandle());
  await answerTheRest(page);
  await chooseFreePlan(page);
  await expect(page).toHaveURL(/\/campus$/);
  await openDiscover(page);

  // Nobody else on the campus yet: the empty state, not an error or a bundled profile.
  await expect(page.getByRole("heading", { name: "No one here yet." })).toBeVisible();
  // Free's 7, plus the 2 bonus swaps the approved card earned.
  await expect(likesLeft(page, "9 swaps")).toBeVisible();

  // Two classmates join (through the real API); Discover shows them.
  const others = await Promise.all([
    apiStudent(browser, CAMPUS, { name: "Bob Kapoor", identity: "man" }),
    apiStudent(browser, CAMPUS, { name: "Cara Mehta" }),
  ]);
  await openDiscover(page);
  await expect(topCard(page)).toHaveAccessibleName(/^(Bob Kapoor|Cara Mehta), /, { timeout: 20_000 });

  // A filter nobody fits, applied by the server; clearing it brings them back.
  await page.goto("/preferences");
  await page.getByRole("button", { name: "Civil", exact: true }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Preferences saved").first()).toBeVisible();
  await openDiscover(page);
  await expect(page.getByRole("heading", { name: "No one fits these filters right now." })).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(topCard(page)).toBeVisible();

  // Pass the first; like the second, with the network down the first time.
  const passed = await topName(page);
  await page.getByRole("button", { name: "Pass", exact: true }).click();
  await expect(topCard(page)).not.toHaveAccessibleName(new RegExp(`^${passed}, `));
  const liked = await topName(page);
  browserErrors.allowNetworkFailures();
  await page.route("**/v1/likes", (route) => route.abort("internetdisconnected"));
  await page.getByRole("button", { name: "Like", exact: true }).click();
  await expect(page.getByText("Couldn't send that like").first()).toBeVisible({ timeout: 20_000 });
  await expect(topCard(page)).toHaveAccessibleName(new RegExp(`^${liked}, `)); // put back
  await expect(likesLeft(page, "9 swaps")).toBeVisible(); // nothing was spent

  // Back online: the retry spends exactly one like.
  await page.unroute("**/v1/likes");
  await page.getByRole("button", { name: "Like", exact: true }).click();
  await expect(likesLeft(page, "8 swaps")).toBeVisible();
  await expect(page.getByRole("heading", { name: "You're all caught up." })).toBeVisible();

  // A reload, then a reopened browser: the same server state.
  await page.reload();
  await expect(likesLeft(page, "8 swaps")).toBeVisible();
  await expect(page.getByRole("heading", { name: "You're all caught up." })).toBeVisible();
  const saved = await context.storageState();
  const reopened = await browser.newContext({ storageState: saved });
  const again = await reopened.newPage();
  await again.goto("/profile");
  await expect(again.getByText("Free · 8 swaps left")).toBeVisible();
  await expect(again.getByText("Free swaps don't refill")).toBeVisible();
  await reopened.close();

  await Promise.all(others.map((student) => student.context().close()));
});
