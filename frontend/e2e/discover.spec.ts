// Phase 9 milestone: Discover is the server's. Three real students (real sign-up,
// live check, profile and photos) see each other; the order and the reasons come
// from the server; pass, undo, filters, block and report all persist there.
import type { Browser, Page } from "@playwright/test";
import { createProfile, joinWithEmail, passHumanCheck } from "./support/auth";
import { uniqueHandle } from "./support/onboarding";
import { expect, makeHermetic, test } from "./support/test";

const BOB = {
  name: "Bob Kapoor",
  identity: "man",
  interests: ["Music", "Books", "Food"],
};
const CARA = {
  name: "Cara Mehta",
  program: "Civil",
  interests: ["Gaming", "Art", "Fashion"],
  vibes: ["Social"],
  campusRhythm: ["Hostel chill"],
  firstHangout: ["Food hunt"],
  intention: "casual_dating",
};

/** The spec's own campus (added by the E2E server), so only its students meet. */
const campusEmail = () =>
  `e2e-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}@e2e-discover.ac.in`;

/** A student with a finished profile, in their own browser. */
async function student(browser: Browser, answers: Record<string, unknown>): Promise<Page> {
  // The live check uses the (fake) camera, like the main page's context.
  const context = await browser.newContext({ permissions: ["camera"] });
  await makeHermetic(context);
  const page = await context.newPage();
  await joinWithEmail(page, campusEmail());
  await passHumanCheck(page);
  await createProfile(page, uniqueHandle(), answers);
  return page;
}

/** The card on top of the deck (its label names them and says why they're there). */
const topCard = (page: Page) => page.getByLabel(/Why you're seeing them:/).first();

async function openDiscover(page: Page) {
  await page.goto("/discover");
  await expect(page.getByRole("heading", { name: "Discover" })).toBeVisible();
}

test("Discover shows real students, and every decision is the server's", async ({
  page,
  browser,
}) => {
  // Three students made through the UI (photos processed by the server) take a while,
  // and longer on a shared CI runner.
  test.setTimeout(240_000);
  const bob = await student(browser, BOB);
  const cara = await student(browser, CARA);
  await joinWithEmail(page, campusEmail());
  await passHumanCheck(page);
  await createProfile(page, uniqueHandle(), { name: "Alice Rao" });

  // The deck: Bob first (they share the most), with the server's reasons.
  await openDiscover(page);
  await expect(topCard(page)).toHaveAccessibleName(
    /^Bob Kapoor, \d+\..*Why you're seeing them: You both chose Campus walk, Looking for the same thing, 2 shared interests\./,
    { timeout: 20_000 },
  );

  // Pass → Cara; Undo → Bob again. The undo happened on the server: a reload agrees.
  await page.getByRole("button", { name: "Pass", exact: true }).click();
  // They share only a year, which orders the deck but is never shown.
  await expect(topCard(page)).toHaveAccessibleName(
    /^Cara Mehta, .*Why you're seeing them: Someone from another corner of campus/,
  );
  await page.getByRole("button", { name: "Undo last pass" }).click();
  await expect(topCard(page)).toHaveAccessibleName(/^Bob Kapoor, /);
  await page.reload();
  await expect(topCard(page)).toHaveAccessibleName(/^Bob Kapoor, /);

  // A pass is kept on the server: after a reload Bob is gone.
  await page.getByRole("button", { name: "Pass", exact: true }).click();
  await expect(topCard(page)).toHaveAccessibleName(/^Cara Mehta, /);
  await page.reload();
  await expect(topCard(page)).toHaveAccessibleName(/^Cara Mehta, /);

  // Blocking Cara hides them both ways.
  await page.getByRole("button", { name: "View profile" }).click();
  await page.getByLabel("Report or block Cara Mehta").click();
  await page.getByRole("button", { name: "Block Cara Mehta", exact: true }).click();
  await page.getByRole("button", { name: "Block Cara Mehta", exact: true }).click(); // confirm
  await expect(page.getByText("You're all caught up.")).toBeVisible();
  await openDiscover(cara);
  await expect(topCard(cara)).toHaveAccessibleName(/^Bob Kapoor, /, { timeout: 20_000 });
  await expect(cara.getByLabel(/^Alice Rao, /)).toHaveCount(0);

  // Unblocking (Settings) brings them back as someone new.
  await page.goto("/settings");
  await page.getByRole("button", { name: /^Blocked profiles/ }).click();
  await expect(page.getByText("@" , { exact: false }).first()).toBeVisible();
  await page.getByRole("button", { name: "Unblock" }).click();
  await expect(page.getByText("You haven't blocked anyone.")).toBeVisible();
  await openDiscover(page);
  await expect(topCard(page)).toHaveAccessibleName(/^Cara Mehta, /);

  // Filters are saved on the server and applied there.
  await page.goto("/preferences");
  await page.getByRole("button", { name: "Civil", exact: true }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Preferences saved").first()).toBeVisible();
  await openDiscover(page);
  await expect(topCard(page)).toHaveAccessibleName(/^Cara Mehta, /);

  // Reporting Cara sends a real report and hides them from Alice only.
  await page.getByRole("button", { name: "View profile" }).click();
  await page.getByLabel("Report or block Cara Mehta").click();
  await page.getByRole("button", { name: "Report Cara Mehta", exact: true }).click();
  await page.getByRole("button", { name: "Fake profile or spam" }).click();
  await page.getByRole("button", { name: "Send report" }).click();
  await expect(page.getByText("Thanks for telling us.")).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByText("You're all caught up.")).toBeVisible();
  await openDiscover(bob);
  await expect(topCard(bob)).toBeVisible({ timeout: 20_000 });
  await expect(bob.getByLabel(/^Cara Mehta, /).first()).toBeAttached();

  await bob.context().close();
  await cara.context().close();
});
