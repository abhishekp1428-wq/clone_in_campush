// Phase 7 milestone: new account → verification → onboarding → complete profile
// → reload → the profile persists (it lives on the server now). Real API,
// database, Redis, email and object storage; every question is answered through
// the UI, photos included (Phase 8: real uploads).
import {
  enterCode,
  joinWithEmail,
  latestCode,
  mailFor,
  passHumanCheck,
} from "./support/auth";
import {
  answerFirstThree,
  answerTheRest,
  chooseFreePlan,
  continueButton,
  progressIs,
  uniqueHandle,
} from "./support/onboarding";
import { expect, test } from "./support/test";

test("a new student finishes onboarding and the profile persists", async ({ page, context, browser }) => {
  test.setTimeout(120_000);
  const handle = uniqueHandle();
  await joinWithEmail(page);
  await passHumanCheck(page);
  await answerFirstThree(page, handle);
  await answerTheRest(page);

  // The celebration hands over to plan selection; the free plan goes to Discover.
  await chooseFreePlan(page);
  await expect(page).toHaveURL(/\/campus$/);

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
  test.setTimeout(120_000);
  await joinWithEmail(page);
  await passHumanCheck(page);
  await answerFirstThree(page, uniqueHandle());
  await answerTheRest(page);
  await chooseFreePlan(page);
  await expect(page).toHaveURL(/\/campus$/);

  await page.goto("/edit-profile");
  await page.getByLabel("Bio").fill("Updated bio: sunsets, samosas and startup ideas.");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page).toHaveURL(/\/profile$/);
  await page.reload();
  await expect(page.getByText("Updated bio: sunsets, samosas and startup ideas.")).toBeVisible();
});
