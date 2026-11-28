// Set me up end to end: the server picks one person from what two students
// share; a student with too little on their profile is asked to finish it
// first; the pick is stored, so asking again shows the same person.
import type { Page } from "@playwright/test";
import { createProfile } from "./support/auth";
import { uniqueHandle } from "./support/onboarding";
import { giveProfilePhotos } from "./support/photos";
import { apiStudent, campusEmail, signUpByApi } from "./support/students";
import { expect, test } from "./support/test";

/** The spec's own campus (added by the E2E server), so only its students meet. */
const CAMPUS = "e2e-setmeup.ac.in";

const COMPLETE = {
  interests: ["Music", "Books", "Food"],
  bio: "Chai first, plans second. Always up for a long walk and a longer playlist.",
};

/** Three photos, a bio of 40+ characters and two prompts: what Set me up asks for. */
async function completeStudent(browser: Parameters<typeof apiStudent>[0], name: string, identity: string) {
  const page = await apiStudent(browser, CAMPUS, { name, identity, ...COMPLETE });
  await giveProfilePhotos(page, 3);
  return page;
}

const sheet = (page: Page) => page.getByRole("dialog");

async function openDiscover(page: Page) {
  await page.goto("/discover");
  await expect(page.getByRole("heading", { name: "Discover" })).toBeVisible();
}

async function openSetMeUp(page: Page) {
  await page.getByRole("button", { name: "Set me up" }).click();
}

test("a student with too little on their profile is asked to finish it first", async ({ page }) => {
  await signUpByApi(page, campusEmail(CAMPUS));
  // Two photos and the default one-line bio: not enough to go on.
  await createProfile(page, uniqueHandle(), { name: "Short Profile" });
  await openDiscover(page);
  await openSetMeUp(page);
  await expect(sheet(page).getByRole("heading", { name: "Finish your profile first" })).toBeVisible();
  await expect(sheet(page).getByText("Add a third photo")).toBeVisible();
  await expect(sheet(page).getByText("Write a bio of a few lines")).toBeVisible();
  await expect(sheet(page).getByRole("button", { name: "Edit profile" })).toBeVisible();
});

test("the pick is shown, liked for free, matched by a like back, and stored", async ({ browser }) => {
  test.setTimeout(240_000);
  const alice = await completeStudent(browser, "Alice Rao", "woman");
  const bob = await completeStudent(browser, "Bob Kapoor", "man");

  await openDiscover(alice);
  await openSetMeUp(alice);
  // The reveal plays, then lands on the card of the one person who fits.
  await expect(sheet(alice).getByText("Your pick.", { exact: true }).first()).toBeVisible({ timeout: 20_000 });
  const card = sheet(alice).getByRole("heading", { name: /^Bob Kapoor, / });
  await expect(card).toBeVisible({ timeout: 20_000 });
  await expect(sheet(alice).getByText("Free", { exact: true })).toBeVisible();
  await sheet(alice).getByRole("button", { name: "Like", exact: true }).click();
  await expect(sheet(alice).getByText("You liked them")).toBeVisible();

  // Bob likes her back from Discover: a match.
  await openDiscover(bob);
  await expect(bob.getByLabel(/^Alice Rao, /).first()).toBeVisible({ timeout: 20_000 });
  await bob.getByRole("button", { name: "Like", exact: true }).click();
  await expect(bob.getByRole("heading", { name: "You matched." })).toBeVisible();

  // Both see the match.
  await alice.goto("/matches");
  await expect(alice.getByRole("button", { name: /^Bob Kapoor, \d+\..*Open Duo$/ })).toBeVisible();
  await bob.goto("/matches");
  await expect(bob.getByRole("button", { name: /^Alice Rao, \d+\..*Open Duo$/ })).toBeVisible();

  // Asking again shows the same pick, not a new one.
  await openDiscover(alice);
  await openSetMeUp(alice);
  await expect(sheet(alice).getByRole("heading", { name: /^Bob Kapoor, / })).toBeVisible({ timeout: 20_000 });
  await expect(sheet(alice).getByText("You liked them")).toBeVisible();
  await expect(sheet(alice).getByText("Your next pick is ready Monday.")).toBeVisible();

  await Promise.all([alice, bob].map((student) => student.context().close()));
});
