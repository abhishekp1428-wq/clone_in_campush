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

const BIO = "Chai first, plans second. Always up for a long walk and a longer playlist.";
/**
 * The interests a pair shares, one set per attempt: on a CI retry the first
 * attempt's students are still on the campus, and a pair sharing a set none of
 * them has can't be outranked by one of them.
 */
const INTERESTS = [
  ["Music", "Books", "Food"],
  ["Gaming", "Art", "Fashion"],
];

/** Three photos, a bio of 40+ characters and two prompts: what Set me up asks for. */
async function completeStudent(
  browser: Parameters<typeof apiStudent>[0],
  name: string,
  identity: string,
  interests: string[],
) {
  const page = await apiStudent(browser, CAMPUS, { name, identity, interests, bio: BIO });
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
  const handle = uniqueHandle();
  await createProfile(page, handle, { name: `Short ${handle.slice(3)}` });
  await openDiscover(page);
  await openSetMeUp(page);
  await expect(sheet(page).getByRole("heading", { name: "Finish your profile first" })).toBeVisible();
  await expect(sheet(page).getByText("Add a third photo")).toBeVisible();
  await expect(sheet(page).getByText("Write a bio of a few lines")).toBeVisible();
  await expect(sheet(page).getByRole("button", { name: "Edit profile" })).toBeVisible();
});

test("the pick is shown, liked for free, matched by a like back, and stored", async ({ browser }, testInfo) => {
  test.setTimeout(240_000);
  // Names of this run's own, so a retry never finds the first attempt's pair.
  const run = uniqueHandle().slice(3);
  const ALICE = `Alice ${run}`;
  const BOB = `Bob ${run}`;
  const interests = INTERESTS[testInfo.retry % INTERESTS.length] ?? [];
  const alice = await completeStudent(browser, ALICE, "woman", interests);
  const bob = await completeStudent(browser, BOB, "man", interests);

  await openDiscover(alice);
  await openSetMeUp(alice);
  // The reveal plays, then lands on the card of the best fit: Bob shares all
  // three of her interests, and nobody else on the campus shares as many.
  await expect(sheet(alice).getByText("Your pick.", { exact: true }).first()).toBeVisible({ timeout: 20_000 });
  const card = sheet(alice).getByRole("heading", { name: new RegExp(`^${BOB}, `) });
  await expect(card).toBeVisible({ timeout: 20_000 });
  await expect(sheet(alice).getByText("Free", { exact: true })).toBeVisible();
  await sheet(alice).getByRole("button", { name: "Like", exact: true }).click();
  await expect(sheet(alice).getByText("You liked them")).toBeVisible();

  // Bob likes her back from Discover: a match.
  await openDiscover(bob);
  await expect(bob.getByLabel(new RegExp(`^${ALICE}, `)).first()).toBeVisible({ timeout: 20_000 });
  await bob.getByRole("button", { name: "Like", exact: true }).click();
  await expect(bob.getByRole("heading", { name: "You matched." })).toBeVisible();

  // Both see the match.
  await alice.goto("/matches");
  await expect(alice.getByRole("button", { name: new RegExp(`^${BOB}, \\d+\\..*Open Duo$`) })).toBeVisible();
  await bob.goto("/matches");
  await expect(bob.getByRole("button", { name: new RegExp(`^${ALICE}, \\d+\\..*Open Duo$`) })).toBeVisible();

  // Asking again shows the same pick, not a new one.
  await openDiscover(alice);
  await openSetMeUp(alice);
  await expect(sheet(alice).getByRole("heading", { name: new RegExp(`^${BOB}, `) })).toBeVisible({ timeout: 20_000 });
  await expect(sheet(alice).getByText("You liked them")).toBeVisible();
  // Free picks weekly from Monday, India time: Monday, or tomorrow on a Sunday.
  await expect(sheet(alice).getByText(/^Your next pick is ready (Monday|tomorrow)\.$/)).toBeVisible();

  await Promise.all([alice, bob].map((student) => student.context().close()));
});
