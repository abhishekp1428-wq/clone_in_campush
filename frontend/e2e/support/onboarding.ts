// Answering onboarding through the UI, shared by the specs that go through it.
import { expect, type Page } from "@playwright/test";
import { expectGridPhotos, photoFile, pickPhotos } from "./photos";

export const uniqueHandle = () =>
  `e2e${Date.now().toString(36).slice(-6)}${Math.random().toString(36).slice(2, 5)}`;

export const continueButton = (page: Page) =>
  page.getByRole("button", { name: "Continue", exact: true });

export async function next(page: Page, label = "Continue") {
  const button = page.getByRole("button", { name: label, exact: true });
  await expect(button).toBeEnabled();
  await button.click();
}

export async function progressIs(page: Page, question: number) {
  await expect(page.getByLabel(`Onboarding progress — question ${question} of 16`)).toBeVisible();
}

/** Questions 1–3: name and username, birthday, identity. */
export async function answerFirstThree(page: Page, handle: string) {
  await page.getByRole("button", { name: "Let's go" }).click();
  await progressIs(page, 1);
  await page.getByLabel("Your name").fill("Aarushi Sharma");
  await page.getByLabel("Username").fill(handle);
  await next(page); // enabled once the server says the handle is free
  await progressIs(page, 2);
  await page.getByLabel("Day").fill("17");
  await page.getByLabel("Month").fill("05");
  await page.getByLabel("Year").fill("2004");
  await next(page);
  await progressIs(page, 3);
  await page.getByRole("button", { name: "Woman", exact: true }).click();
  await next(page);
  await progressIs(page, 4);
}

/** Questions 4–13, ending on the photos question (14). */
export async function answerUpToPhotos(page: Page) {
  await page.getByRole("button", { name: "Computer Science", exact: true }).click();
  await page.getByRole("button", { name: "2nd year", exact: true }).click();
  await page.getByRole("button", { name: "Semester 3", exact: true }).click();
  await next(page);
  await progressIs(page, 5); // city defaults to the campus city
  await next(page);
  await progressIs(page, 6);
  await page.getByRole("radio", { name: /^Slow burn/ }).click();
  await next(page);
  for (const interest of ["Music", "Coffee", "Books"]) {
    await page.getByRole("button", { name: interest, exact: true }).click();
  }
  await next(page);
  await page.getByRole("button", { name: "Calm", exact: true }).click();
  await next(page);
  await page.getByRole("button", { name: "Library regular", exact: true }).click();
  await next(page);
  await progressIs(page, 10);
  await page.getByRole("button", { name: /^Flaky/ }).click();
  await next(page);
  await page.getByRole("button", { name: "Campus walk", exact: true }).click();
  await next(page);
  await progressIs(page, 12);
  await page.getByRole("button", { name: /^My ideal Sunday is…/ }).click();
  await page.getByLabel("My ideal Sunday is…").fill("Chai, a long walk and no plans.");
  await next(page);
  await page.getByRole("button", { name: /^I'm surprisingly good at…/ }).click();
  await page.getByLabel("I'm surprisingly good at…").fill("Remembering birthdays.");
  await next(page);
  await progressIs(page, 14);
}

/** From the photos question (with its photos in) to "Looks good". */
export async function finishFromPhotos(page: Page) {
  await next(page);
  await page.getByLabel("Bio").fill("Tea, trees and terrible puns. Ask me about my playlist.");
  await next(page, "Preview profile");
  await progressIs(page, 16);
  await page.getByRole("button", { name: "Looks good ✦" }).click();
}

/** Questions 4–16 with two uploaded photos, then "Looks good". */
export async function answerTheRest(page: Page) {
  await answerUpToPhotos(page);
  await pickPhotos(page, [await photoFile(page, 10), await photoFile(page, 200)]);
  await expectGridPhotos(page, 2);
  await finishFromPhotos(page);
}

/** Plan selection: tap the Free card, then start. */
export async function chooseFreePlan(page: Page) {
  await page.getByText("Free", { exact: true }).click();
  await page.getByRole("button", { name: "Start free" }).click();
}
