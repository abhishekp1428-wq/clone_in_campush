// Phase 13 milestone: two students chat in their Duo, both ways, live. Typing and
// read receipts are real, a message sent while the network is down goes through
// once when it comes back ("tap to retry"), and the conversation is the server's
// (it survives a reload).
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
const CAMPUS = "e2e-chat.ac.in";

const log = (page: Page, partner: string) =>
  page.getByRole("log", { name: `Conversation with ${partner}` });

/** One message on screen (its bubble is named for the reaction it opens). */
const bubble = (page: Page, partner: string, text: string) =>
  log(page, partner).getByRole("button", { name: `React to “${text}”`, exact: true });

async function say(page: Page, partner: string, text: string) {
  await page.getByLabel(`Message ${partner}`, { exact: true }).fill(text);
  await page.getByRole("button", { name: "Send message", exact: true }).click();
}

test("two students chat live: typing, receipts, a resend after a drop, and a reload", async ({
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

  await page.goto(`/duo/${duoId}/chat`);
  await bob.goto(`/duo/${duoId}/chat`);
  await expect(log(page, "Bob Kapoor")).toBeVisible();
  await expect(log(bob, "Alice Rao")).toBeVisible();

  // Alice types: Bob sees it, then the message itself.
  await page.getByLabel("Message Bob Kapoor", { exact: true }).fill("Chai at 5");
  await expect(bob.getByText("typing…", { exact: true })).toBeVisible();
  await page.getByLabel("Message Bob Kapoor", { exact: true }).fill("Chai at 5?");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(bubble(bob, "Alice Rao", "Chai at 5?")).toBeVisible();

  // Bob's chat is open, so it's read: Alice sees "Read" under her message.
  await expect(log(page, "Bob Kapoor").getByText("Read", { exact: true })).toBeVisible();

  // Bob answers; Alice sees it without reloading.
  await say(bob, "Alice Rao", "Yes! Canteen?");
  await expect(bubble(page, "Bob Kapoor", "Yes! Canteen?")).toBeVisible();

  // The network drops as Alice sends: it waits, then goes through once on retry.
  browserErrors.allowNetworkFailures();
  await page.context().setOffline(true);
  await say(page, "Bob Kapoor", "See you there");
  await expect(page.getByText("Couldn't send. Tap to retry")).toBeVisible();
  await page.context().setOffline(false);
  await page.getByText("Couldn't send. Tap to retry").click();
  await expect(bubble(bob, "Alice Rao", "See you there")).toBeVisible();
  await expect(bubble(bob, "Alice Rao", "See you there")).toHaveCount(1);

  // The conversation is the server's: a reload shows it all, in order.
  await page.reload();
  await expect(bubble(page, "Bob Kapoor", "See you there")).toBeVisible();
  const order = await log(page, "Bob Kapoor")
    .getByRole("button", { name: /^React to “/ })
    .evaluateAll((buttons) => buttons.map((button) => button.getAttribute("aria-label")));
  expect(order).toEqual(["React to “Chai at 5?”", "React to “Yes! Canteen?”", "React to “See you there”"]);

  await bob.context().close();
});
