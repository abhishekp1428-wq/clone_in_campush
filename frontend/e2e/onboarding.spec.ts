// Phase 7 milestone: new account → verification → onboarding → complete profile
// → reload → the profile persists (it lives on the server now). Real API,
// database, Redis and email; every question is answered through the UI.
import type { Page } from "@playwright/test";
import {
  enterCode,
  joinWithEmail,
  latestCode,
  mailFor,
  passHumanCheck,
} from "./support/auth";
import { expect, test } from "./support/test";

const uniqueHandle = () => `e2e${Date.now().toString(36).slice(-6)}${Math.random().toString(36).slice(2, 5)}`;

const continueButton = (page: Page) => page.getByRole("button", { name: "Continue", exact: true });

async function next(page: Page, label = "Continue") {
  const button = page.getByRole("button", { name: label, exact: true });
  await expect(button).toBeEnabled();
  await button.click();
}

async function progressIs(page: Page, question: number) {
  await expect(page.getByLabel(`Onboarding progress — question ${question} of 16`)).toBeVisible();
}

/** Questions 1–3: name and username, birthday, identity. */
async function answerFirstThree(page: Page, handle: string) {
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

/** Plan selection: tap the Free card, then start. */
async function chooseFreePlan(page: Page) {
  await page.getByText("Free", { exact: true }).click();
  await page.getByRole("button", { name: "Start free" }).click();
}

/** Questions 4–16, then "Looks good". */
async function answerTheRest(page: Page) {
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
  const addDemo = page.getByRole("button", { name: "No photos handy? Add a demo photo" });
  await addDemo.click();
  await addDemo.click();
  await next(page);
  await page.getByLabel("Bio").fill("Tea, trees and terrible puns. Ask me about my playlist.");
  await next(page, "Preview profile");
  await progressIs(page, 16);
  await page.getByRole("button", { name: "Looks good ✦" }).click();
}

test("a new student finishes onboarding and the profile persists", async ({ page, context, browser }) => {
  const handle = uniqueHandle();
  await joinWithEmail(page);
  await passHumanCheck(page);
  await answerFirstThree(page, handle);
  await answerTheRest(page);

  // The celebration hands over to plan selection; the free plan goes to Discover.
  await chooseFreePlan(page);
  await expect(page).toHaveURL(/\/discover$/);

  // Reload: the server has the profile.
  await page.goto("/profile");
  await expect(page.getByText("Aarushi Sharma, ", { exact: false })).toBeVisible();
  await expect(page.getByText(`@${handle}`)).toBeVisible();
  await page.reload();
  await expect(page.getByText(`@${handle}`)).toBeVisible();

  // Close the browser and come back.
  const saved = await context.storageState();
  await context.close();
  const reopened = await browser.newContext({ storageState: saved });
  const again = await reopened.newPage();
  await again.goto("/profile");
  await expect(again.getByText(`@${handle}`)).toBeVisible();
  await reopened.close();
});

test("onboarding resumes where the student stopped, even on another device", async ({ page, browser }) => {
  const email = await joinWithEmail(page);
  await passHumanCheck(page);
  await answerFirstThree(page, uniqueHandle());
  await expect(continueButton(page)).toBeVisible();
  await page.waitForTimeout(800); // autosave runs shortly after the last answer

  // Same browser, reloaded.
  await page.reload();
  await progressIs(page, 4);

  // A different device: log in with a fresh code and pick up at question 4.
  const other = await browser.newContext();
  const phone = await other.newPage();
  await phone.goto("/login");
  await phone.getByLabel("College email").fill(email);
  const alreadySeen = (await mailFor(email)).length;
  await phone.getByRole("button", { name: "Send code" }).click();
  await enterCode(phone, await latestCode(email, alreadySeen));
  await expect(phone).toHaveURL(/\/onboarding$/);
  await progressIs(phone, 4);
  await other.close();
});

test("edits to the profile are saved on the server", async ({ page }) => {
  await joinWithEmail(page);
  await passHumanCheck(page);
  await answerFirstThree(page, uniqueHandle());
  await answerTheRest(page);
  await chooseFreePlan(page);
  await expect(page).toHaveURL(/\/discover$/);

  await page.goto("/edit-profile");
  await page.getByLabel("Bio").fill("Updated bio: sunsets, samosas and startup ideas.");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page).toHaveURL(/\/profile$/);
  await page.reload();
  await expect(page.getByText("Updated bio: sunsets, samosas and startup ideas.")).toBeVisible();
});
