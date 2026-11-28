// Wave 4, After dark: two students, two browsers, one Duo. The shelf appears only
// once both have switched it on, and the other one's switch is a quiet line in
// Duo settings. Truth or Dare is played through all six turns; switching off
// mid-game shows the off state on the other phone; and Swim Team is swum
// together, live, to its end.
import type { Page } from "@playwright/test";
import { createProfile } from "./support/auth";
import { uniqueHandle } from "./support/onboarding";
import { grantPlan } from "./support/plans";
import { apiStudent, campusEmail, likeByApi, profileIdOf, signUpByApi } from "./support/students";
import { expect, test } from "./support/test";

/** A campus the E2E server registers; these students meet only through the likes below. */
const CAMPUS = "e2e-activities.ac.in";
const ALICE = "Alice Rao";
const BOB = "Bob Kapoor";

async function matchedPair(page: Page, browser: Parameters<typeof apiStudent>[0]) {
  const bob = await apiStudent(browser, CAMPUS, { name: BOB, identity: "man" });
  await signUpByApi(page, campusEmail(CAMPUS));
  await createProfile(page, uniqueHandle(), { name: ALICE });
  await grantPlan(page);
  await grantPlan(bob);
  const [aliceId, bobId] = await Promise.all([profileIdOf(page), profileIdOf(bob)]);
  await likeByApi(bob, aliceId);
  const duoId = (await likeByApi(page, bobId)).matchId ?? "";
  expect(duoId).not.toBe("");
  return { bob, duoId };
}

/** The student's own After dark switch, straight through the API (as the app sends it). */
async function switchByApi(page: Page, duoId: string, on: boolean): Promise<void> {
  const status = await page.evaluate(
    async ([id, value]) => {
      const response = await fetch(`/v1/duos/${id}/after-dark`, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
        body: JSON.stringify({ on: value }),
      });
      return response.status;
    },
    [duoId, on] as const,
  );
  expect(status).toBe(200);
}

async function openGames(page: Page, duoId: string) {
  await page.goto(`/duo/${duoId}/room/games`);
  await expect(page.getByRole("heading", { name: "Games", level: 1 })).toBeVisible();
}

const shelf = (page: Page) => page.getByRole("heading", { name: "After dark", exact: true });
const row = (page: Page, title: string) => page.getByRole("button", { name: title, exact: true });
const startButton = (page: Page) => page.getByRole("button", { name: /^(Start|Play with .+)$/ });

async function openFromRow(page: Page, title: string, inPlay: ReturnType<Page["getByText"]>) {
  await row(page, title).click();
  await expect(startButton(page).or(inPlay)).toBeVisible();
  if (await startButton(page).isVisible()) await startButton(page).click();
  await expect(inPlay).toBeVisible();
}

const welcomeClosed = new WeakSet<Page>();

async function openSettings(page: Page, duoId: string) {
  // The first Duo's welcome opens by itself 750 ms after the home loads, or once
  // the settings sheet closes: on a slow machine it lands over the settings
  // button, so close it whenever it shows.
  if (!welcomeClosed.has(page)) {
    welcomeClosed.add(page);
    await page.addLocatorHandler(page.getByRole("heading", { name: "Welcome to your Duo." }), async () => {
      await page.getByRole("button", { name: "Let's start" }).click();
    });
  }
  await page.goto(`/duo/${duoId}`);
  await page.getByRole("button", { name: "Duo settings" }).click();
  await expect(page.getByRole("switch", { name: "After dark" })).toBeVisible();
}

test("after dark shows only once both switch it on, and the other one's switch is a quiet line", async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const { bob, duoId } = await matchedPair(page, browser);

  await openGames(page, duoId);
  await expect(shelf(page)).toHaveCount(0);

  // Alice switches it on: her line says it waits for Bob; Bob's says she turned it on.
  await openSettings(page, duoId);
  await page.getByRole("switch", { name: "After dark" }).click();
  await expect(page.getByText(`On for you. It shows up once ${BOB} switches it on too.`)).toBeVisible();
  await openSettings(bob, duoId);
  await expect(bob.getByText(`${ALICE} turned this on.`)).toBeVisible();
  await expect(bob.getByRole("switch", { name: "After dark" })).toHaveAttribute("aria-checked", "false");

  // Still hidden for both, until Bob switches it on too.
  for (const each of [page, bob]) {
    await openGames(each, duoId);
    await expect(shelf(each)).toHaveCount(0);
  }
  await openSettings(bob, duoId);
  await bob.getByRole("switch", { name: "After dark" }).click();
  await expect(bob.getByText("On for both of you. Either of you can switch it off.")).toBeVisible();
  for (const each of [page, bob]) {
    await openGames(each, duoId);
    await expect(shelf(each)).toBeVisible();
    for (const title of ["Truth or Dare", "Egg Race", "Swim Team"]) await expect(row(each, title)).toBeVisible();
  }
});

/** One turn: pick a chit, then answer, skip or do it. */
async function takeTurn(page: Page, choice: "Truth" | "Dare", reply: { answer?: string; skip?: boolean }) {
  await page.getByRole("button", { name: new RegExp(`^${choice}`) }).click();
  if (reply.skip) {
    await page.getByRole("button", { name: "Skip", exact: true }).click();
  } else if (choice === "Truth") {
    await page.getByLabel("Your answer").fill(reply.answer ?? "");
    await page.getByRole("button", { name: "Send", exact: true }).click();
  } else {
    await page.getByRole("button", { name: "Done", exact: true }).click();
  }
}

test("two students play Truth or Dare through all six turns", async ({ page, browser }) => {
  test.setTimeout(300_000);
  const { bob, duoId } = await matchedPair(page, browser);
  await switchByApi(page, duoId, true);
  await switchByApi(bob, duoId, true);

  const yourPick = (p: Page) => p.getByText("Truth or dare?", { exact: true });
  await openGames(page, duoId);
  await openFromRow(page, "Truth or Dare", yourPick(page));
  await openGames(bob, duoId);
  await openFromRow(bob, "Truth or Dare", bob.getByText(`${ALICE} is choosing…`));

  await takeTurn(page, "Truth", { answer: "Your laugh, across the canteen." });
  await expect(yourPick(bob)).toBeVisible();
  // Bob reads her answer on his own turn.
  await expect(bob.locator("p:not([aria-live])").filter({ hasText: "Your laugh, across the canteen." })).toBeVisible();
  await takeTurn(bob, "Dare", {});
  await expect(yourPick(page)).toBeVisible();
  await expect(page.getByText(`${BOB} did the dare.`).first()).toBeVisible();
  await takeTurn(page, "Truth", { skip: true });
  await expect(yourPick(bob)).toBeVisible();
  await takeTurn(bob, "Truth", { answer: "The fest, second year." });
  await expect(yourPick(page)).toBeVisible();
  await takeTurn(page, "Dare", { skip: true });
  await expect(yourPick(bob)).toBeVisible();
  await takeTurn(bob, "Dare", {});

  for (const each of [page, bob]) {
    await expect(each.getByRole("heading", { name: "Six turns, all in.", level: 1 })).toBeVisible();
  }
});

test("switching off mid-game shows the off state on the other phone", async ({ page, browser }) => {
  test.setTimeout(240_000);
  const { bob, duoId } = await matchedPair(page, browser);
  await switchByApi(page, duoId, true);
  await switchByApi(bob, duoId, true);
  await openGames(page, duoId);
  await openFromRow(page, "Truth or Dare", page.getByText("Truth or dare?", { exact: true }));

  await switchByApi(bob, duoId, false);
  await expect(page.getByText("After dark is off in this Duo.")).toBeVisible();
  await page.getByRole("button", { name: "Back to games" }).click();
  await expect(shelf(page)).toHaveCount(0);
});

test("swim team: two browsers swim together to the end", async ({ page, browser }) => {
  test.setTimeout(240_000);
  const { bob, duoId } = await matchedPair(page, browser);
  await switchByApi(page, duoId, true);
  await switchByApi(bob, duoId, true);

  const ready = (p: Page) => p.getByRole("button", { name: "Ready", exact: true });
  await openGames(page, duoId);
  await openGames(bob, duoId);
  await openFromRow(page, "Swim Team", ready(page));
  await openFromRow(bob, "Swim Team", ready(bob));
  await expect(ready(page)).toBeEnabled();
  await expect(ready(bob)).toBeEnabled();
  await ready(page).click();
  await ready(bob).click();

  // Nobody steers: the swimmer goes straight on until something's in the way.
  for (const each of [page, bob]) {
    await expect(each.getByRole("heading", { name: /^\d+ m together\.$/, level: 1 })).toBeVisible({ timeout: 120_000 });
  }
  const [aliceSays, bobSays] = await Promise.all([
    page.getByRole("heading", { name: /together\.$/, level: 1 }).textContent(),
    bob.getByRole("heading", { name: /together\.$/, level: 1 }).textContent(),
  ]);
  expect(aliceSays).toBe(bobSays); // one result for both
});
