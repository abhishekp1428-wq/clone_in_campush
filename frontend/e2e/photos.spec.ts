// Phase 8 milestone: photos go to production media infrastructure. A student
// uploads real photos during onboarding (browser → object storage with a signed
// form → the API checks, re-encodes and moderates them), reorders them, reloads,
// finishes, then changes them in Edit profile. Real API, database, Redis and
// object store (RustFS locally, S3 in production).
import type { Page } from "@playwright/test";
import { joinWithEmail, passHumanCheck } from "./support/auth";
import {
  answerFirstThree,
  answerUpToPhotos,
  chooseFreePlan,
  finishFromPhotos,
  progressIs,
  uniqueHandle,
} from "./support/onboarding";
import {
  expectGridPhotos,
  gridPhotoIds,
  notAPhoto,
  photoFile,
  photoIdOf,
  pickPhotos,
} from "./support/photos";
import { expect, test } from "./support/test";

/** Every grid photo really loaded (decoded pixels), from the store. */
async function expectPhotosLoaded(page: Page) {
  const images = page.getByRole("img", { name: /^Photo \d+$/ });
  await expect
    .poll(async () =>
      images.evaluateAll((all) =>
        all.every((image) => {
          const img = image as HTMLImageElement;
          return img.complete && img.naturalWidth > 0 && img.src.includes("X-Amz-Signature=");
        }),
      ),
    )
    .toBe(true);
}

async function mainProfilePhotoId(page: Page, name: string): Promise<string> {
  const src = await page.getByRole("img", { name, exact: true }).first().getAttribute("src");
  return photoIdOf(src ?? "");
}

test("photos upload to storage, keep their order across a reload, and change later", async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  await joinWithEmail(page);
  await passHumanCheck(page);
  await answerFirstThree(page, uniqueHandle());
  await answerUpToPhotos(page);
  const next = page.getByRole("button", { name: "Continue", exact: true });

  // Not an image: refused on the device before anything is uploaded.
  await pickPhotos(page, [notAPhoto()]);
  await expect(page.getByRole("alert")).toHaveText(
    "We couldn't open that photo. Try a JPG, PNG or WebP.",
  );
  await expect(next).toBeDisabled();

  // Three real photos: uploaded, processed, shown from the store.
  await pickPhotos(page, [
    await photoFile(page, 10),
    await photoFile(page, 130),
    await photoFile(page, 250),
  ]);
  await expectGridPhotos(page, 3);
  await expectPhotosLoaded(page);
  const [first, second, third] = await gridPhotoIds(page);
  expect(new Set([first, second, third]).size).toBe(3);

  // The last photo becomes the main one.
  await page.getByRole("button", { name: "Move photo 3 earlier" }).click();
  await page.getByRole("button", { name: "Move photo 2 earlier" }).click();
  await expect.poll(() => gridPhotoIds(page)).toEqual([third, first, second]);

  // The photo grid is the server's: a reload brings back the same photos, in order.
  await page.waitForTimeout(800); // progress autosaves shortly after the last change
  await page.reload();
  await progressIs(page, 13);
  await expectGridPhotos(page, 3);
  expect(await gridPhotoIds(page)).toEqual([third, first, second]);

  // The store is private: without the signature a photo can't be fetched.
  const signed = await page.getByRole("img", { name: "Photo 1" }).getAttribute("src");
  expect((await request.get(signed ?? "")).status()).toBe(200);
  expect((await request.get((signed ?? "").split("?")[0] ?? "")).status()).toBe(403);

  // Removing one deletes it.
  await page.getByRole("button", { name: "Remove photo 3" }).click();
  await expectGridPhotos(page, 2);
  await finishFromPhotos(page);
  await chooseFreePlan(page);
  await expect(page).toHaveURL(/\/campus$/);

  // The profile's main photo is the one moved first.
  await page.goto("/profile");
  expect(await mainProfilePhotoId(page, "Aarushi Sharma")).toBe(third);

  // Edit profile: a finished profile keeps two photos.
  await page.goto("/edit-profile");
  await expectGridPhotos(page, 2);
  const save = page.getByRole("button", { name: "Save", exact: true });
  await page.getByRole("button", { name: "Remove photo 2" }).click();
  await expect(page.getByText("Keep at least 2 photos on your profile.")).toBeVisible();
  await expect(save).toBeDisabled();

  // Replace it with a new photo and make that the main one.
  await pickPhotos(page, [await photoFile(page, 300)]);
  await expectGridPhotos(page, 2);
  const [, added] = await gridPhotoIds(page);
  await page.getByRole("button", { name: "Move photo 2 earlier" }).click();
  await expect(save).toBeEnabled();
  await save.click();
  await expect(page).toHaveURL(/\/profile$/);
  expect(await mainProfilePhotoId(page, "Aarushi Sharma")).toBe(added);

  // Saved on the server.
  await page.reload();
  expect(await mainProfilePhotoId(page, "Aarushi Sharma")).toBe(added);
  await page.goto("/edit-profile");
  await expectGridPhotos(page, 2);
  expect(await gridPhotoIds(page)).toEqual([added, third]);
});
