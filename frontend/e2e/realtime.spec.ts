// Phase 12 milestone: two students, two browsers, one live Duo. Each sees where
// the other really is (online, in a room, gone), and when one blocks, the other's
// open Duo ends at once, with no reload and without saying why.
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
const CAMPUS = "e2e-realtime.ac.in";

/** The Duo home says where the other person is, in a line like "Bob Kapoor's here now". */
const presence = (page: Page, line: string) => page.getByText(line, { exact: true }).first();

test("two students in one Duo see each other live, and a block ends it at once", async ({
  page,
  browser,
  browserErrors,
}) => {
  test.setTimeout(180_000);
  const bob = await apiStudent(browser, CAMPUS, { name: "Bob Kapoor", identity: "man" });
  await signUpByApi(page, campusEmail(CAMPUS));
  await createProfile(page, uniqueHandle(), { name: "Alice Rao" });
  const [aliceId, bobId] = await Promise.all([profileIdOf(page), profileIdOf(bob)]);
  await likeByApi(bob, aliceId);
  const duoId = (await likeByApi(page, bobId)).matchId ?? "";

  const bobContext = bob.context();
  await bob.close();

  // Alice opens the Duo first: Bob isn't around.
  await page.goto(`/duo/${duoId}`);
  await expect(presence(page, "Bob Kapoor isn't here right now")).toBeVisible();

  // Bob opens it too: each sees the other arrive, live.
  const bobAgain = await bobContext.newPage();
  await bobAgain.goto(`/duo/${duoId}`);
  await expect(presence(page, "Bob Kapoor's here now")).toBeVisible();
  await expect(presence(bobAgain, "Alice Rao's here now")).toBeVisible();

  // Bob opens Games: Alice sees he's looking for something to play.
  await bobAgain.goto(`/duo/${duoId}/room/games`);
  await expect(presence(page, "Bob Kapoor's picking a game")).toBeVisible();
  await bobAgain.goBack();
  await expect(presence(page, "Bob Kapoor's here now")).toBeVisible();

  // Bob closes the app: he's gone.
  await bobAgain.close();
  await expect(presence(page, "Bob Kapoor isn't here right now")).toBeVisible();

  // Bob blocks Alice (from a new tab): her open Duo ends there and then.
  const again = await bobContext.newPage();
  await again.goto("/help");
  browserErrors.allowStatus(410); // anything the app still asks of the ended Duo
  await blockByApi(again, aliceId);
  await expect(page.getByRole("heading", { name: "Couldn't find this Duo." })).toBeVisible();
  await expect(page.getByText(/block/i)).toHaveCount(0);

  await bobContext.close();
});
