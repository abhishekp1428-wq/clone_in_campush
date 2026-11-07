// Phase 11 milestone: a match opens a Duo that is the server's. Its address is the
// match's id, mute is saved on the server (clearing the browser changes nothing),
// a report from inside is about that Duo and it carries on, and when the other
// student blocks, the Duo is over for both, without saying why.
import type { Page } from "@playwright/test";
import { createProfile } from "./support/auth";
import { uniqueHandle } from "./support/onboarding";
import {
  apiStudent,
  blockByApi,
  campusEmail,
  likeByApi,
  profileIdOf,
  signUpByApi,
} from "./support/students";
import { expect, test } from "./support/test";

/** The spec's own campus (added by the E2E server), so only its students meet. */
const CAMPUS = "e2e-duos.ac.in";

const muteSwitch = (page: Page) =>
  page.getByRole("switch", { name: "Mute notifications", exact: true });

async function openSettings(page: Page) {
  await page.getByRole("button", { name: "Duo settings", exact: true }).click();
  await expect(muteSwitch(page)).toBeVisible();
}

test("a Duo is the server's: its address, its mute, a report, and its end", async ({
  page,
  browser,
  browserErrors,
}) => {
  test.setTimeout(180_000);
  // The first Duo's welcome opens by itself a moment later, and again once the
  // browser's storage is wiped: close it whenever it does.
  await page.addLocatorHandler(page.getByRole("heading", { name: "Welcome to your Duo." }), async () => {
    await page.getByRole("button", { name: "Let's start" }).click();
  });
  const bob = await apiStudent(browser, CAMPUS, { name: "Bob Kapoor", identity: "man" });
  await signUpByApi(page, campusEmail(CAMPUS));
  await createProfile(page, uniqueHandle(), { name: "Alice Rao" });
  const [aliceId, bobId] = await Promise.all([profileIdOf(page), profileIdOf(bob)]);
  expect((await likeByApi(bob, aliceId)).outcome).toBe("liked");
  const matched = await likeByApi(page, bobId);
  expect(matched.outcome).toBe("matched");
  const duoId = matched.matchId ?? "";

  // Alice opens it from Matches: the Duo's address is the server's id.
  await page.goto("/matches");
  await page.getByRole("button", { name: /^Bob Kapoor, \d+\..*Open Duo$/ }).click();
  await expect(page).toHaveURL(new RegExp(`/duo/${duoId}$`));

  // Mute is saved on the server: it survives wiping this browser's storage.
  await openSettings(page);
  await expect(muteSwitch(page)).toHaveAttribute("aria-checked", "false");
  await muteSwitch(page).click();
  await expect(page.getByText("Notifications muted", { exact: true })).toBeVisible();
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await openSettings(page);
  await expect(muteSwitch(page)).toHaveAttribute("aria-checked", "true");

  // A report from inside the Duo goes to moderators; the Duo carries on.
  await page.getByRole("button", { name: "Report", exact: true }).click();
  await page.getByRole("button", { name: "Harassment or threats" }).click();
  await page.getByLabel("Anything else we should know? (optional)").fill("Kept pushing to meet.");
  await page.getByRole("button", { name: "Send report" }).click();
  await expect(page.getByText("Thanks for telling us.")).toBeVisible();
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: "Duo settings", exact: true })).toBeVisible();

  // Bob blocks Alice: for her, the Duo is over, and nothing says why.
  await blockByApi(bob, aliceId);
  browserErrors.allowStatus(410); // the app asks about the Duo and hears "ended"
  await page.reload();
  await expect(page.getByRole("heading", { name: "Couldn't find this Duo." })).toBeVisible();
  await expect(page.getByText(/block/i)).toHaveCount(0);
  await page.goto("/matches");
  await expect(page.getByRole("heading", { name: "Matches", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Bob Kapoor, .*Open Duo$/ })).toHaveCount(0);

  await bob.context().close();
});
