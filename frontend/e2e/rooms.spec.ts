// Phase 15 milestone: a Duo's rooms are shared. Alice invites Bob to the Music
// Room from its tile in Hang out; he sees it on his Duo home, which she sees too, and joins. In the room they hear the same
// song: she presses play, he listens along, and her pause pauses it for him.
import type { Page } from "@playwright/test";
import { createProfile } from "./support/auth";
import { uniqueHandle } from "./support/onboarding";
import {
  apiStudent,
  campusEmail,
  likeByApi,
  profileIdOf,
  signUpByApi,
} from "./support/students";
import { expect, test } from "./support/test";

/** The spec's own campus (added by the E2E server), so only its students meet. */
const CAMPUS = "e2e-rooms.ac.in";

/** Opens the Duo home, past the first-Duo welcome. */
async function openDuo(page: Page, duoId: string) {
  await page.goto(`/duo/${duoId}`);
  await page.getByRole("button", { name: "Let's start" }).click();
}

const playButton = (page: Page) => page.getByRole("button", { name: "Play", exact: true });
const pauseButton = (page: Page) => page.getByRole("button", { name: "Pause", exact: true });

test("an invitation to the Music Room, and play and pause shared between two students", async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  const bob = await apiStudent(browser, CAMPUS, { name: "Bob Kapoor", identity: "man" });
  await signUpByApi(page, campusEmail(CAMPUS));
  await createProfile(page, uniqueHandle(), { name: "Alice Rao" });
  const [aliceId, bobId] = await Promise.all([profileIdOf(page), profileIdOf(bob)]);
  await likeByApi(bob, aliceId);
  const duoId = (await likeByApi(page, bobId)).matchId ?? "";

  // Alice invites Bob to the Music Room from its tile in Hang out, and her home
  // shows how it's going: the tile says Invited, the line up top that it's sent.
  await openDuo(page, duoId);
  await page.getByRole("button", { name: "Invite Bob Kapoor to the Music Room", exact: true }).click();
  await expect(page.getByText("Invitation to the Music Room sent", { exact: true })).toBeVisible();
  await expect(page.getByText("Invited", { exact: true })).toBeVisible();

  // Bob sees it (and Alice sees that he has), then joins.
  await openDuo(bob, duoId);
  await expect(bob.getByText("Alice Rao invited you to the Music Room.", { exact: true })).toBeVisible();
  await expect(page.getByText("Waiting for Bob Kapoor…", { exact: true })).toBeVisible();
  await bob.getByRole("button", { name: "Join Alice Rao", exact: true }).click();
  await expect(page.getByText("Bob Kapoor joined you in the Music Room", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Go", exact: true }).click();

  // The same song on both.
  const title = page.getByRole("heading", { level: 1 });
  await expect(title).toBeVisible();
  const song = (await title.textContent()) ?? "";
  await expect(bob.getByRole("heading", { level: 1, name: song })).toBeVisible();

  // Alice presses play; Bob sees she's listening, and listens along.
  await playButton(page).click();
  await expect(pauseButton(page)).toBeVisible();
  await expect(bob.getByText("Alice Rao is listening", { exact: true })).toBeVisible();
  await playButton(bob).click();
  await expect(pauseButton(bob)).toBeVisible();

  // Her pause pauses it for him too.
  await pauseButton(page).click();
  await expect(playButton(page)).toBeVisible();
  await expect(playButton(bob)).toBeVisible();
  await expect(bob.getByText("Alice Rao is here", { exact: true })).toBeVisible();

  // Opening the room again later finds the same song, paused where they left it.
  await bob.reload();
  await expect(bob.getByRole("heading", { level: 1, name: song })).toBeVisible();
  await expect(playButton(bob)).toBeVisible();

  await bob.context().close();
});
