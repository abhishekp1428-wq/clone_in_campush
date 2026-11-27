// Wave 1 of the Duo's games ("The Last Page"): two students, two browsers, one
// Duo. They play Stone Paper Scissors and Book Cricket to the end from the
// Games screen; both see who took it and the gold stub it leaves, and each
// game's row then says it was played once. A round of Name Place Animal Thing
// reveals both sheets to both, scored by the server.
import type { Page } from "@playwright/test";
import { createProfile } from "./support/auth";
import { uniqueHandle } from "./support/onboarding";
import { grantPlan } from "./support/plans";
import { apiStudent, campusEmail, likeByApi, profileIdOf, signUpByApi } from "./support/students";
import { expect, test } from "./support/test";

/**
 * A campus the E2E server already registers. The students meet only through
 * the likes below, so sharing it with the activities spec changes nothing.
 */
const CAMPUS = "e2e-activities.ac.in";

const ALICE = "Alice Rao";
const BOB = "Bob Kapoor";

/** Two students who matched, each on a paid plan (Free allows one game in total). */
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

/** A game's row on the Games screen (its button is named after the game). */
const row = (page: Page, title: string) => page.getByRole("button", { name: title, exact: true });

const startButton = (page: Page) => page.getByRole("button", { name: /^(Start|Play with .+)$/ });

/**
 * Opens a game from its row. It lands on the cover (then Start, or "Play with
 * …" when the other person is around), unless it's already under way: then
 * straight into play, where `inPlay` shows.
 */
async function openFromRow(page: Page, title: string, inPlay: ReturnType<Page["getByRole"]>) {
  await row(page, title).click();
  await expect(startButton(page).or(inPlay)).toBeVisible();
  if (await startButton(page).isVisible()) await startButton(page).click();
  await expect(inPlay).toBeVisible();
}

/** The Games screen, loaded fresh from the server. */
async function openGames(page: Page, duoId: string) {
  await page.goto(`/duo/${duoId}/room/games`);
  await expect(page.getByRole("heading", { name: "Games", level: 1 })).toBeVisible();
}

/** Words on the page itself, not in the screen's live region, which says the same for screen readers. */
const shown = (page: Page, text: string) => page.locator("p:not([aria-live])").filter({ hasText: text });

const finishActions = (page: Page) => page.getByRole("button", { name: "Rematch", exact: true });

test("two students play Tic-tac-toe to the end", async ({ page, browser }) => {
  test.setTimeout(180_000);
  const { bob, duoId } = await matchedPair(page, browser);

  await openGames(page, duoId);
  await openGames(bob, duoId);
  const aliceBoard = page.getByRole("group", { name: "The board" });
  const bobBoard = bob.getByRole("group", { name: "The board" });
  await openFromRow(page, "Tic-tac-toe", aliceBoard);
  await openFromRow(bob, "Tic-tac-toe", bobBoard);
  await expect(page.getByRole("group", { name: "Players" })).toContainText("X");
  await expect(bob.getByRole("group", { name: "Players" })).toContainText("O");

  const play = async (who: Page, at: number) => {
    const rowNumber = Math.floor(at / 3) + 1;
    const columnNumber = (at % 3) + 1;
    const cell = who.getByRole("button", { name: `Row ${rowNumber}, column ${columnNumber}, empty`, exact: true });
    await cell.click();
    await expect(cell).toHaveAttribute("aria-pressed", "true");
    await cell.click();
  };

  await play(page, 0);
  await expect(bob.getByRole("button", { name: `Row 1, column 1, ${ALICE}'s X`, exact: true })).toBeVisible();
  await play(bob, 3);
  await expect(page.getByRole("button", { name: `Row 2, column 1, ${BOB}'s O`, exact: true })).toBeVisible();
  await play(page, 1);
  await expect(bob.getByRole("button", { name: `Row 1, column 2, ${ALICE}'s X`, exact: true })).toBeVisible();
  await play(bob, 4);
  await expect(page.getByRole("button", { name: `Row 2, column 2, ${BOB}'s O`, exact: true })).toBeVisible();
  await play(page, 2);

  await expect(page.getByRole("heading", { name: "You take it.", level: 1 })).toBeVisible();
  await expect(bob.getByRole("heading", { name: `${ALICE} takes it.`, level: 1 })).toBeVisible();
  await expect(page.getByText("You won", { exact: true })).toBeVisible();
  await expect(bob.getByText(`${ALICE} won`, { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Back to games", exact: true }).click();
  await bob.getByRole("button", { name: "Back to games", exact: true }).click();
  await openGames(page, duoId);
  await openGames(bob, duoId);
  await expect(row(page, "Tic-tac-toe")).toHaveAccessibleDescription(/^Played once\b/);
  await expect(row(page, "Tic-tac-toe")).toHaveAccessibleDescription(/Last time: you won/);
  await expect(row(bob, "Tic-tac-toe")).toHaveAccessibleDescription(/^Played once\b/);
  await expect(row(bob, "Tic-tac-toe")).toHaveAccessibleDescription(new RegExp(`Last time: ${ALICE} won`));

  await bob.context().close();
});

/** Whether `page` can open the book now: it's this student's innings and no page is turning. */
async function canBat(page: Page): Promise<boolean> {
  const button = page.getByRole("button", { name: "Open the book", exact: true });
  try {
    return (await button.count()) === 1 && (await button.isEnabled({ timeout: 500 }));
  } catch {
    return false; // the finish took its place between the two looks
  }
}

test("two students play Stone Paper Scissors and Book Cricket to the end, and each counts once", async ({
  page,
  browser,
}) => {
  test.setTimeout(300_000);
  const { bob, duoId } = await matchedPair(page, browser);

  // --- Before: neither game has been played, so each row reads its tagline.
  await openGames(page, duoId);
  await openGames(bob, duoId);
  for (const title of ["Stone Paper Scissors", "Book Cricket"]) {
    await expect(row(page, title)).not.toHaveAccessibleDescription(/Played/);
    await expect(row(bob, title)).not.toHaveAccessibleDescription(/Played/);
  }

  // --- Stone Paper Scissors: Alice throws Stone, Bob Scissors, three times.
  const aliceThrows = page.getByRole("radiogroup", { name: "Your throw" });
  const bobThrows = bob.getByRole("radiogroup", { name: "Your throw" });
  await openFromRow(page, "Stone Paper Scissors", aliceThrows);
  await openFromRow(bob, "Stone Paper Scissors", bobThrows);

  for (let round = 1; round <= 3; round++) {
    await expect(page.getByText(`Round ${round}`, { exact: true })).toBeVisible();
    await expect(bob.getByText(`Round ${round}`, { exact: true })).toBeVisible();
    await page.getByRole("radio", { name: "Stone", exact: true }).click();
    await page.getByRole("button", { name: "Lock in", exact: true }).click();
    // Bob learns only that she threw, never what.
    await expect(bob.getByText(`${ALICE} has thrown.`, { exact: true })).toBeVisible();
    await bob.getByRole("radio", { name: "Scissors", exact: true }).click();
    await bob.getByRole("button", { name: "Lock in", exact: true }).click();

    if (round < 3) {
      // 3 · 2 · 1, then the pair, the same verdict for both.
      await expect(page.getByRole("heading", { name: "Yours.", level: 1 })).toBeVisible();
      await expect(bob.getByRole("heading", { name: `${ALICE}'s.`, level: 1 })).toBeVisible();
      await expect(shown(page, "Stone breaks scissors.")).toHaveText("Stone breaks scissors. Round to you.");
      await expect(shown(bob, "Stone breaks scissors.")).toHaveText(`Stone breaks scissors. Round to ${ALICE}.`);
      await page.getByRole("button", { name: "Next round", exact: true }).click();
      await bob.getByRole("button", { name: "Next round", exact: true }).click();
    }
  }

  // The finish, for both: who took it, and the gold stub with the server's score.
  await expect(page.getByRole("heading", { name: "You take it.", level: 1 })).toBeVisible();
  await expect(bob.getByRole("heading", { name: `${ALICE} takes it.`, level: 1 })).toBeVisible();
  await expect(page.getByText("You won", { exact: true })).toBeVisible();
  await expect(bob.getByText(`${ALICE} won`, { exact: true })).toBeVisible();
  // Winner's number first; the score and the day each stay in one piece (no-break spaces).
  // The day is in the browser's locale: "21 Nov" or "Nov 21".
  await expect(page.getByText(/^Stone Paper Scissors · 3–0\s·\s(?:\d{1,2}\s\w{3}|\w{3}\s\d{1,2})$/)).toBeVisible();
  await expect(bob.getByText(/^Stone Paper Scissors · 3–0\s·\s(?:\d{1,2}\s\w{3}|\w{3}\s\d{1,2})$/)).toBeVisible();
  await expect(finishActions(page)).toBeVisible();
  await expect(finishActions(bob)).toBeVisible();

  // Back to games goes back the way they came: the Games screen.
  await page.getByRole("button", { name: "Back to games", exact: true }).click();
  await bob.getByRole("button", { name: "Back to games", exact: true }).click();
  await expect(row(page, "Stone Paper Scissors")).toBeVisible();
  await expect(row(bob, "Stone Paper Scissors")).toBeVisible();

  // The server counts it once, for both, with how it went.
  await openGames(page, duoId);
  await openGames(bob, duoId);
  await expect(row(page, "Stone Paper Scissors")).toHaveAccessibleDescription(
    /^Played once · Last time: you won, 3–0/,
  );
  await expect(row(bob, "Stone Paper Scissors")).toHaveAccessibleDescription(
    new RegExp(`^Played once · Last time: ${ALICE} won, 3–0`),
  );

  // --- Book Cricket: Alice started it, so she bats first and Bob chases.
  const aliceBat = page.getByRole("button", { name: "Open the book", exact: true });
  const bobBat = bob.getByRole("button", { name: "Open the book", exact: true });
  await openFromRow(page, "Book Cricket", aliceBat);
  await openFromRow(bob, "Book Cricket", bobBat);
  await expect(aliceBat).toBeEnabled();
  await expect(bobBat).toBeDisabled();
  await expect(bob.getByText(`${ALICE} is batting.`, { exact: true })).toBeVisible();

  // Whoever's innings it is opens the book, ball after ball, until the server
  // calls the game. Pages are random, so the number of balls isn't known; an
  // innings is at most 16 balls.
  let balls = 0;
  await expect
    .poll(
      async () => {
        if ((await finishActions(page).isVisible()) && (await finishActions(bob).isVisible())) return "finished";
        if (await canBat(page)) {
          await aliceBat.click({ timeout: 5_000 });
          balls += 1;
        } else if (await canBat(bob)) {
          await bobBat.click({ timeout: 5_000 });
          balls += 1;
        }
        return `${balls} balls`;
      },
      { message: "Book Cricket reaches its finish on both screens", timeout: 150_000, intervals: [150] },
    )
    .toBe("finished");
  expect(balls).toBeGreaterThanOrEqual(2);
  expect(balls).toBeLessThanOrEqual(32);

  // Both see the same result, each from their side, and the same stub line.
  const verdict = ((await page.getByRole("heading", { level: 1 }).textContent()) ?? "").trim();
  const mirrored: Record<string, { bob: string; aliceStub: string; bobStub: string }> = {
    "You take it.": { bob: `${ALICE} takes it.`, aliceStub: "You won", bobStub: `${ALICE} won` },
    [`${BOB} takes it.`]: { bob: "You take it.", aliceStub: `${BOB} won`, bobStub: "You won" },
    "Nobody takes it.": { bob: "Nobody takes it.", aliceStub: "A draw", bobStub: "A draw" },
  };
  const expected = mirrored[verdict];
  expect(expected, `Alice's finish heading "${verdict}"`).toBeDefined();
  if (!expected) return;
  await expect(bob.getByRole("heading", { level: 1, name: expected.bob })).toBeVisible();
  await expect(page.getByText(expected.aliceStub, { exact: true })).toBeVisible();
  await expect(bob.getByText(expected.bobStub, { exact: true })).toBeVisible();
  const stubLine = /^Book Cricket · \d+\sto\s\d+\s·\s(?:\d{1,2}\s\w{3}|\w{3}\s\d{1,2})$/;
  await expect(page.getByText(stubLine)).toBeVisible();
  await expect(bob.getByText(stubLine)).toBeVisible();
  expect(await bob.getByText(stubLine).textContent()).toBe(await page.getByText(stubLine).textContent());

  await page.getByRole("button", { name: "Back to games", exact: true }).click();
  await bob.getByRole("button", { name: "Back to games", exact: true }).click();
  await expect(row(page, "Book Cricket")).toBeVisible();

  // Played once, for both; Stone Paper Scissors is still once.
  await openGames(page, duoId);
  await openGames(bob, duoId);
  for (const title of ["Stone Paper Scissors", "Book Cricket"]) {
    await expect(row(page, title)).toHaveAccessibleDescription(/^Played once\b/);
    await expect(row(bob, title)).toHaveAccessibleDescription(/^Played once\b/);
  }

  await bob.context().close();
});

test("a round of Name Place Animal Thing: both open the letter, both hand in, one sheet for both", async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  const { bob, duoId } = await matchedPair(page, browser);

  // Alice starts it from its cover; Bob, opening it after, goes straight into her game.
  const path = `/duo/${duoId}/play/name_place_animal_thing`;
  const aliceShow = page.getByRole("button", { name: "Show the letter", exact: true });
  const bobShow = bob.getByRole("button", { name: "Show the letter", exact: true });
  await page.goto(path);
  await expect(startButton(page).or(aliceShow)).toBeVisible();
  if (await startButton(page).isVisible()) await startButton(page).click();
  await expect(aliceShow).toBeVisible();
  await bob.goto(path);
  await expect(startButton(bob).or(bobShow)).toBeVisible();
  if (await startButton(bob).isVisible()) await startButton(bob).click();
  await expect(bobShow).toBeVisible();

  // Each opens the round themselves; the server draws one letter for both.
  await aliceShow.click();
  await bobShow.click();
  const aliceLetter = page.getByRole("heading", { level: 1, name: /^The letter is [A-Z]$/ });
  const bobLetter = bob.getByRole("heading", { level: 1, name: /^The letter is [A-Z]$/ });
  await expect(aliceLetter).toBeVisible();
  await expect(bobLetter).toBeVisible();
  const letter = ((await aliceLetter.textContent()) ?? "").trim().slice(-1);
  await expect(bobLetter).toHaveAccessibleName(`The letter is ${letter}`);
  await expect(page.getByRole("timer")).toBeVisible();
  const wrong = letter === "A" ? "B" : "A";

  // Alice: four good answers. Bob: the same name (5 each), his own place (10),
  // no animal (0), and a thing on the wrong letter (0). So 35 to 15.
  const sheet = async (who: Page, answers: Record<"Name" | "Place" | "Animal" | "Thing", string>) => {
    for (const [field, value] of Object.entries(answers)) {
      await who.getByLabel(field, { exact: true }).fill(value);
    }
    await who.getByRole("button", { name: "Hand it in", exact: true }).click();
  };
  const sameName = `${letter}eela`;
  await sheet(page, { Name: sameName, Place: `${letter}akeside`, Animal: `${letter}emur`, Thing: `${letter}antern` });
  await expect(page.getByText(`Sealed. Waiting for ${BOB}'s sheet.`, { exact: true })).toBeVisible();
  await sheet(bob, { Name: sameName, Place: `${letter}ighthouse`, Animal: "", Thing: `${wrong}ottle` });

  // Both sheets, side by side, for both; the totals as the server scored them.
  await expect(page.getByRole("table", { name: `Your sheet and ${BOB}'s` })).toBeVisible();
  await expect(bob.getByRole("table", { name: `Your sheet and ${ALICE}'s` })).toBeVisible();
  await expect(shown(page, "ahead by")).toHaveText(`You're ahead by 20. And you both wrote ${sameName}.`);
  await expect(shown(bob, "ahead by")).toHaveText(`${ALICE}'s ahead by 20. And you both wrote ${sameName}.`);
  const total = (who: Page, label: string) =>
    who.locator("p", { has: who.locator("small", { hasText: new RegExp(`^${label}$`) }) });
  await expect(total(page, "You")).toHaveText(`35You`);
  await expect(total(page, BOB)).toHaveText(`15${BOB}`);
  await expect(total(bob, "You")).toHaveText(`15You`);
  await expect(total(bob, ALICE)).toHaveText(`35${ALICE}`);
  // The row they both wrote is marked, for both, and only that row.
  const marked = /^(Name|Place|Animal|Thing)\s*, the same$/;
  await expect(page.getByRole("rowheader", { name: marked })).toHaveAccessibleName(/^Name\s*, the same$/);
  await expect(bob.getByRole("rowheader", { name: marked })).toHaveAccessibleName(/^Name\s*, the same$/);

  await bob.context().close();
});
