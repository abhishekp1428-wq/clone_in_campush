// The Duo's newer games and the campus board: two students, two browsers, one
// Duo. They name their Duo (one proposes, the other accepts), play a game of
// Tic-tac-toe and find themselves on the week's board; play a move of Chess;
// and answer a Quiz Battle question each, which shows its answer to both.
import type { Page } from "@playwright/test";
import { createProfile } from "./support/auth";
import { uniqueHandle } from "./support/onboarding";
import { grantPlan } from "./support/plans";
import { apiStudent, campusEmail, likeByApi, profileIdOf, signUpByApi } from "./support/students";
import { expect, test } from "./support/test";

const CAMPUS = "e2e-activities.ac.in";

async function matchedPair(page: Page, browser: Parameters<typeof apiStudent>[0]) {
  const bob = await apiStudent(browser, CAMPUS, { name: "Bob Kapoor", identity: "man" });
  await signUpByApi(page, campusEmail(CAMPUS));
  await createProfile(page, uniqueHandle(), { name: "Alice Rao" });
  await grantPlan(page);
  await grantPlan(bob);
  const [aliceId, bobId] = await Promise.all([profileIdOf(page), profileIdOf(bob)]);
  await likeByApi(bob, aliceId);
  const duoId = (await likeByApi(page, bobId)).matchId ?? "";
  expect(duoId).not.toBe("");
  return { bob, duoId };
}

/** A game's activity runs through the API, as the app calls it (same origin, the student's cookies). */
async function api(page: Page, path: string, body?: unknown): Promise<Record<string, unknown>> {
  return page.evaluate(
    async ({ path, body }) => {
      const response = await fetch(path, {
        method: body === undefined ? "GET" : "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (!response.ok) throw new Error(`${response.status} ${await response.text()}`);
      return (await response.json()) as Record<string, unknown>;
    },
    { path, body },
  );
}

async function openGames(page: Page, duoId: string) {
  await page.goto(`/duo/${duoId}/room/games`);
  await expect(page.getByRole("heading", { name: "Games", level: 1 })).toBeVisible();
}

async function openGame(page: Page, title: string, inPlay: ReturnType<Page["getByRole"]>) {
  await page.getByRole("button", { name: title, exact: true }).click();
  const start = page.getByRole("button", { name: /^(Start|Play with .+)$/ });
  await expect(start.or(inPlay)).toBeVisible();
  if (await start.isVisible()) await start.click();
  await expect(inPlay).toBeVisible();
}

test("a Duo names itself together and finds itself on the campus board", async ({ page, browser }) => {
  test.setTimeout(150_000);
  const { bob, duoId } = await matchedPair(page, browser);
  // The first Duo's welcome opens by itself 750 ms after each home loads, and on a slow
  // machine it lands over what the test presses next: close it whenever it shows.
  for (const student of [page, bob]) {
    await student.addLocatorHandler(student.getByRole("heading", { name: "Welcome to your Duo." }), async () => {
      await student.getByRole("button", { name: "Let's start" }).click();
    });
  }
  const name = `Owls ${uniqueHandle().slice(-6)}`;

  await page.goto(`/duo/${duoId}`);
  await page.getByRole("button", { name: "Duo settings" }).click();
  await page.getByRole("button", { name: /Name your Duo/ }).click();
  await page.getByLabel("Suggest a name").fill(name);
  await page.getByRole("button", { name: "Send to Bob Kapoor" }).click();
  await expect(page.getByText(/^You proposed/)).toContainText(name);

  await bob.goto(`/duo/${duoId}`);
  const card = bob.getByRole("region", { name: "A name for your Duo" });
  await expect(card).toContainText(`Alice Rao wants to call your Duo ${name}`);
  await card.getByRole("button", { name: "Accept" }).click();
  await expect(card).toBeHidden();

  // A finished game puts them on this week's "Together" board.
  const run = await api(page, `/v1/duos/${duoId}/activity-runs`, { kind: "tic_tac_toe" });
  const moves: [Page, number][] = [[page, 0], [bob, 3], [page, 1], [bob, 4], [page, 2]];
  for (const [n, [who, at]] of moves.entries()) {
    await api(who, `/v1/duos/${duoId}/activity-runs/${String(run.id)}/answers`, {
      clientCommandId: `ttt-${n}-${uniqueHandle()}`,
      roundKey: `m${n + 1}`,
      answer: { type: "move", at },
    });
  }

  await openGames(page, duoId);
  await page.getByRole("button", { name: "Board" }).click();
  const board = page.getByRole("dialog");
  await expect(board.getByText(name)).toBeVisible();
  await expect(board.getByText(/You're #\d+ with 1\./)).toBeVisible();
  await bob.context().close();
});

test("a move of Chess reaches the other side of the board", async ({ page, browser }) => {
  test.setTimeout(150_000);
  const { bob, duoId } = await matchedPair(page, browser);
  await openGames(page, duoId);
  const board = page.getByRole("grid", { name: "The board" });
  await openGame(page, "Chess", board);
  await board.getByRole("gridcell", { name: "e2, white pawn" }).click();
  await board.getByRole("gridcell", { name: "e4, can move here" }).click();
  await page.getByRole("button", { name: "Play e2 to e4" }).click();

  await openGames(bob, duoId);
  const theirs = bob.getByRole("grid", { name: "The board" });
  await openGame(bob, "Chess", theirs);
  await expect(theirs.getByRole("gridcell", { name: "e4, white pawn" })).toBeVisible();
  await expect(bob.getByText("You're black")).toBeVisible();
  await bob.context().close();
});

test("each answers a Quiz Battle question, and both then see the answer", async ({ page, browser }) => {
  test.setTimeout(150_000);
  const { bob, duoId } = await matchedPair(page, browser);
  for (const who of [page, bob]) {
    await openGames(who, duoId);
    await openGame(who, "Quiz Battle", who.getByRole("button", { name: /Show the question|Next question/ }));
    await who.getByRole("button", { name: "Show the question" }).click();
    await who.getByRole("group", { name: "Options" }).getByRole("button").first().click();
  }
  for (const who of [page, bob]) {
    await expect(who.getByLabel("Right answer")).toBeVisible({ timeout: 15_000 });
  }
  await bob.context().close();
});
