// Phase 14 milestone: two students play Duo activities with each other. The
// server picks the questions (both see the same one), every answer stays sealed
// until both are in (the other screen never shows it early), a run resumes after
// a reload, and the reveal reaches both.
import type { Page } from "@playwright/test";
import { createProfile } from "./support/auth";
import { uniqueHandle } from "./support/onboarding";
import { grantPlan } from "./support/plans";
import {
  apiStudent,
  campusEmail,
  likeByApi,
  profileIdOf,
  signUpByApi,
} from "./support/students";
import { expect, test } from "./support/test";

/** The spec's own campus (added by the E2E server), so only its students meet. */
const CAMPUS = "e2e-activities.ac.in";

const ALICE_ANSWER = "The rooftop at sunset, every single time.";
const BOB_ANSWER = "Chai from the gate stall after a long lab.";

const choices = (page: Page) => page.getByRole("radiogroup");

/**
 * A game opens on its cover, unless it's already under way (then straight back
 * in): start it from the cover if that's where it opened.
 */
async function openGame(page: Page, path: string) {
  await page.goto(path);
  const start = page.getByRole("button", { name: /^(Start|Play with .+)$/ });
  await expect(start.or(choices(page))).toBeVisible();
  if (await start.isVisible()) await start.click();
}

test("two students play This or That and Our Questions, sealed until both are in", async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  const bob = await apiStudent(browser, CAMPUS, { name: "Bob Kapoor", identity: "man" });
  await signUpByApi(page, campusEmail(CAMPUS));
  await createProfile(page, uniqueHandle(), { name: "Alice Rao" });
  // Starting an activity costs a feature use, and this spec starts two. Free
  // allows one in total, so on Free the second would answer 402 and this would
  // be a test of the paywall rather than of the game. The refusal itself is
  // covered by the backend's own tests.
  await grantPlan(page);
  await grantPlan(bob);
  const [aliceId, bobId] = await Promise.all([profileIdOf(page), profileIdOf(bob)]);
  await likeByApi(bob, aliceId);
  const duoId = (await likeByApi(page, bobId)).matchId ?? "";

  // --- This or That: one question, both pick, both see both.
  // Alice starts it from its cover; Bob, opening it after, goes straight into her game.
  await openGame(page, `/duo/${duoId}/play/this_or_that`);
  await expect(choices(page)).toBeVisible();
  await openGame(bob, `/duo/${duoId}/play/this_or_that`);
  const question = await choices(page).getAttribute("aria-label");
  await expect(choices(bob)).toHaveAttribute("aria-label", question ?? "");

  await choices(page).getByRole("radio").first().click();
  await page.getByRole("button", { name: "Lock in", exact: true }).click();
  await expect(page.getByRole("button", { name: "Locked in", exact: true })).toBeVisible();
  // Bob learns only that she picked.
  await expect(bob.getByText("Alice Rao has picked", { exact: true })).toBeVisible();
  await choices(bob).getByRole("radio").last().click();
  await bob.getByRole("button", { name: "Lock in", exact: true }).click();
  await expect(page.getByText("You went different ways.", { exact: true })).toBeVisible();
  await expect(bob.getByText("You went different ways.", { exact: true })).toBeVisible();

  // --- Our Questions: the same question for both, answers sealed until the reveal.
  await page.goto(`/duo/${duoId}/play/our_questions`);
  await bob.goto(`/duo/${duoId}/play/our_questions`);
  const aliceBox = page.getByLabel("Your answer", { exact: true });
  await expect(aliceBox).toBeVisible();
  await expect(bob.getByLabel("Your answer", { exact: true })).toBeVisible();
  const prompt = await page.locator(".font-display").filter({ hasText: "?" }).first().textContent();
  await expect(bob.getByText(prompt ?? "", { exact: true })).toBeVisible();

  await aliceBox.fill(ALICE_ANSWER);
  await page.getByRole("button", { name: "Lock in answer", exact: true }).click();
  await expect(page.getByText(/Bob Kapoor is answering…|Waiting for Bob Kapoor…/)).toBeVisible();

  // Bob is told she answered, and nothing of what she wrote.
  await expect(bob.getByText("Alice Rao has answered. You'll see both together.")).toBeVisible();
  await expect(bob.getByText(ALICE_ANSWER)).toHaveCount(0);
  expect(await bob.content()).not.toContain(ALICE_ANSWER);

  // A reload resumes her run: still locked in, still waiting.
  await page.reload();
  await expect(page.getByText(/Bob Kapoor is answering…|Waiting for Bob Kapoor…/)).toBeVisible();

  await bob.getByLabel("Your answer", { exact: true }).fill(BOB_ANSWER);
  await bob.getByRole("button", { name: "Lock in answer", exact: true }).click();

  // Both are in: "Ready?" on both, and one reveal shows both answers to both.
  await expect(page.getByText("Ready?", { exact: true })).toBeVisible();
  await expect(bob.getByText("Ready?", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Reveal", exact: true }).click();
  await expect(page.getByText(BOB_ANSWER, { exact: true })).toBeVisible();
  await expect(page.getByText(ALICE_ANSWER, { exact: true })).toBeVisible();
  await expect(bob.getByText(ALICE_ANSWER, { exact: true })).toBeVisible();
  await expect(bob.getByText("You both said something interesting.", { exact: true })).toBeVisible();

  await bob.context().close();
});
