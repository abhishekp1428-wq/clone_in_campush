// The Campus feed: one student posts a real photo through the media pipeline
// (browser → object storage with a signed form → the API checks, re-encodes and
// moderates it), the other sees it on their campus, likes it, and asks them to a
// game. The invite is answered live, both play a round, and the end says it
// isn't saved. Real API, database, Redis and object store.
import type { Page } from "@playwright/test";
import { createProfile } from "./support/auth";
import { uniqueHandle } from "./support/onboarding";
import { photoFile } from "./support/photos";
import { apiStudent, campusEmail, signUpByApi } from "./support/students";
import { expect, test } from "./support/test";

/** The spec's own campus (added by the E2E server), so only its students meet. */
const CAMPUS = "e2e-campus.ac.in";

const CAPTION = "Golden hour behind the library";

/** Posts one photo with the "+ New post" button, and waits for it to appear. */
async function post(page: Page, caption: string): Promise<void> {
  await page.getByRole("button", { name: "New post" }).first().click();
  await page.getByTestId("campus-photo-input").setInputFiles(await photoFile(page, 210));
  // The photo uploads and is checked before Share is offered.
  const share = page.getByRole("button", { name: "Share with campus" });
  await expect(share).toBeEnabled({ timeout: 60_000 });
  await page.getByLabel("Caption").fill(caption);
  await share.click();
  await expect(page.getByText(caption, { exact: false })).toBeVisible({ timeout: 30_000 });
}

/** The post's photo, really loaded from the store (decoded pixels, signed URL). */
async function expectPhotoLoaded(page: Page, name: RegExp): Promise<void> {
  const image = page.getByRole("img", { name }).first();
  await expect(image).toBeVisible({ timeout: 30_000 });
  await expect
    .poll(
      async () =>
        image.evaluate((element) => {
          const img = element as HTMLImageElement;
          return img.complete && img.naturalWidth > 0 && img.src.includes("X-Amz-Signature=");
        }),
      { timeout: 30_000 },
    )
    .toBe(true);
}

test("a post reaches the campus, and a game is played from it and never saved", async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const bob = await apiStudent(browser, CAMPUS, { name: "Bob Kapoor", identity: "man" });
  await signUpByApi(page, campusEmail(CAMPUS));
  await createProfile(page, uniqueHandle(), { name: "Alice Rao" });

  // Alice posts. Her own post shows the like count; nobody else's does.
  await page.goto("/campus");
  await expect(page.getByRole("heading", { name: "Campus" })).toBeVisible();
  await post(page, CAPTION);
  await expect(page.getByText("0 likes · only you see this")).toBeVisible();

  // Bob sees it on his campus, by name, with the photo really loaded.
  await bob.goto("/campus");
  await expect(bob.getByText(CAPTION, { exact: false })).toBeVisible({ timeout: 30_000 });
  await expectPhotoLoaded(bob, /^Alice: /);
  await expect(bob.getByText("only you see this")).toHaveCount(0);

  // He double-taps the photo to like it: Alice's own count goes up live,
  // without her reloading.
  await bob.getByRole("img", { name: /^Alice: / }).dblclick();
  await expect(bob.getByRole("button", { name: "Liked", exact: true })).toBeVisible();
  await expect(page.getByText("1 like · only you see this")).toBeVisible({ timeout: 30_000 });

  // And the heart takes it back.
  await bob.getByRole("button", { name: "Liked", exact: true }).click();
  await expect(bob.getByRole("button", { name: "Like", exact: true })).toBeVisible();
  await expect(page.getByText("0 likes · only you see this")).toBeVisible({ timeout: 30_000 });

  // He asks her to play; she is told, and accepts.
  await bob.getByRole("button", { name: "Play with Alice" }).click();
  await expect(bob.getByText("Waiting for Alice…")).toBeVisible();
  const invite = page.getByRole("alertdialog", { name: /Bob Kapoor wants to play/ });
  await expect(invite).toBeVisible({ timeout: 30_000 });
  await invite.getByRole("button", { name: "Play" }).click();

  // Both land in the same game, on its first round.
  for (const player of [page, bob]) {
    await expect(player).toHaveURL(/\/campus\/game\//, { timeout: 30_000 });
    // Exact: the invite banner's "This or That · 5 quick rounds" is still fading out.
    await expect(player.getByText("This or That", { exact: true })).toBeVisible();
  }
  await expect(page.getByText("You & Bob")).toBeVisible();
  await expect(bob.getByText("You & Alice")).toBeVisible();

  // Alice picks first. Bob is told she has, but not what she chose.
  await page.getByTestId("game-option").first().click();
  await expect(page.getByText(/Waiting for Bob/)).toBeVisible();
  await expect(bob.getByText("Alice has picked. Your turn.")).toBeVisible({ timeout: 30_000 });

  // Bob picks too, and the round is revealed to both.
  await bob.getByTestId("game-option").first().click();
  for (const player of [page, bob]) {
    await expect(player.getByText(/Same pick!|Different picks/)).toBeVisible({ timeout: 30_000 });
  }

  // Leaving ends it for both, and says plainly that nothing was kept.
  await page.getByRole("button", { name: "Leave the game" }).click();
  await expect(page).toHaveURL(/\/campus$/);
  await expect(bob.getByText("Alice left the game.")).toBeVisible({ timeout: 30_000 });
  await expect(bob.getByText("Nothing was saved. It's like it never happened.")).toBeVisible();

});
