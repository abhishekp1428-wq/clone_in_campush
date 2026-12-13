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

/** The card on top of This or That's pad (the one before may still be sliding off). */
const card = (page: Page) => page.getByRole("group").last();
const progress = (page: Page) => page.getByRole("progressbar", { name: "Your cards" });
const strip = (page: Page) => page.getByRole("list", { name: "How each card went" });

/**
 * A game opens on its cover, unless it's already under way (then straight back
 * in): start it from the cover if that's where it opened.
 */
async function openGame(page: Page, path: string) {
  await page.goto(path);
  const start = page.getByRole("button", { name: /^(Start|Play with .+)$/ });
  await expect(start.or(card(page))).toBeVisible();
  if (await start.isVisible()) await start.click();
  await expect(card(page)).toBeVisible();
}

/** Answers the whole hand, ten cards: `side` for each, the first flagged with "I'll defend this" if asked. */
async function playHand(page: Page, side: (card: number) => "first" | "last", { flagFirst = false } = {}) {
  for (let i = 0; i < 10; i += 1) {
    await expect(progress(page)).toHaveAttribute("aria-valuenow", String(i));
    const label = (await card(page).getAttribute("aria-label")) ?? "";
    expect(label.endsWith("Last one.")).toBe(i === 9);
    if (i === 0 && flagFirst) await page.getByRole("button", { name: "I'll defend this", exact: true }).click();
    await card(page).getByRole("button")[side(i)]().click();
    await expect(progress(page)).toHaveAttribute("aria-valuenow", String(i + 1));
    if (i < 9) await expect(card(page)).not.toHaveAttribute("aria-label", label);
  }
}

test("two students play This or That and Our Questions, sealed until both are in", async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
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

  // --- This or That, live: the same ten cards for both, answered in one go each.
  // Alice starts it from its cover; Bob, opening it after, goes straight into her game.
  const game = `/duo/${duoId}/play/this_or_that`;
  await openGame(page, game);
  await openGame(bob, game);
  await expect(card(bob)).toHaveAttribute("aria-label", (await card(page).getAttribute("aria-label")) ?? "");

  await playHand(page, () => "first", { flagFirst: true });
  await expect(page.getByText("Done. Waiting for Bob Kapoor", { exact: true })).toBeVisible();
  // Bob learns how many she has answered, and nothing of her picks or her flag.
  await expect(progress(bob)).toHaveAttribute("aria-valuetext", "0 of 10. Alice Rao has answered 10.");
  await expect(strip(bob)).toHaveCount(0);
  await expect(bob.getByText(/will die on the hill/)).toHaveCount(0);

  // He disagrees with her on the first card only, so her stand is the headline.
  await playHand(bob, (i) => (i === 0 ? "last" : "first"));
  for (const [screen, line] of [
    [page, /^You'll die on the hill of .+\.$/],
    [bob, /^Alice Rao will die on the hill of .+\.$/],
  ] as const) {
    await expect(strip(screen).getByRole("listitem")).toHaveCount(10);
    await expect(screen.getByRole("heading", { name: line })).toBeVisible();
    await expect(screen.getByText("Kept in your Duo.", { exact: true })).toBeVisible();
  }

  // --- This or That, in turns: Alice plays a fresh hand while Bob is away.
  await bob.goto(`/duo/${duoId}`);
  await page.getByRole("button", { name: "Rematch", exact: true }).click();
  await expect(progress(page)).toHaveAttribute("aria-valuenow", "0");
  await playHand(page, () => "first");
  await expect(page.getByText("Bob Kapoor plays theirs later", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Back to games", exact: true }).click();

  // Bob plays his later, and gets the reveal at once; Alice, coming back, gets hers.
  await openGame(bob, game);
  await playHand(bob, () => "first");
  for (const screen of [bob, page]) {
    if (screen === page) await page.goto(game);
    await expect(strip(screen).getByRole("listitem")).toHaveCount(10);
    await expect(screen.getByRole("heading", { name: /^You both picked .+\.$/ })).toBeVisible();
  }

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
