// Helpers for the sign-in specs: unique addresses, and reading codes from the
// API's outbox (EMAIL_TRANSPORT=outbox writes each email to a file).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page } from "@playwright/test";
import { giveProfilePhotos, photoFile } from "./photos";
import { E2E_MAIL_DIR } from "./server";

interface SentEmail {
  to: string;
  subject: string;
}

/**
 * A fresh student address, in the college's pattern (`25mc1ab2`: batch, branch,
 * entry semester, initials, serial), so the card check can match a roll number
 * in it. Random enough that two students never share a roll number.
 */
export function studentLocalPart(): string {
  const pick = (from: string) => from[Math.floor(Math.random() * from.length)] ?? "a";
  const letters = "abcdefghijklmnopqrstuvwxyz";
  const number = (low: number, high: number) => low + Math.floor(Math.random() * (high - low + 1));
  return `${number(10, 99)}${pick(letters)}${pick(letters)}${number(1, 8)}${pick(letters)}${pick(letters)}${number(1, 999)}`;
}

/** A fresh address on the campus domain (the outbox accepts any recipient). */
export function newStudentEmail(): string {
  return `${studentLocalPart()}@mitsgwl.ac.in`;
}

/** Everything the API wrote to the outbox for `to`, newest first (file names sort by time). */
export async function mailFor(to: string): Promise<SentEmail[]> {
  let names: string[];
  try {
    names = readdirSync(E2E_MAIL_DIR).filter((name) => name.endsWith(".json"));
  } catch {
    return []; // nothing sent yet
  }
  return names
    .sort()
    .reverse()
    .map((name) => JSON.parse(readFileSync(join(E2E_MAIL_DIR, name), "utf8")) as SentEmail)
    .filter((email) => email.to.toLowerCase() === to.toLowerCase());
}

/**
 * The code in the newest email to `to`, once more than `alreadySeen` emails
 * have arrived for it (so a resend or a second sign-in waits for its own email).
 */
export async function latestCode(to: string, alreadySeen = 0): Promise<string> {
  const found = { code: "" };
  await expect
    .poll(
      async () => {
        const messages = await mailFor(to);
        if (messages.length <= alreadySeen) return false;
        const match = messages[0]?.subject.match(/^(\d{6}) is your Campus Crush code$/);
        found.code = match?.[1] ?? "";
        return found.code !== "";
      },
      { timeout: 10_000, message: `no sign-in code emailed to ${to}` },
    )
    .toBe(true);
  return found.code;
}

export async function enterCode(page: Page, code: string): Promise<void> {
  await page.getByLabel("Digit 1 of 6").fill(code);
}

/** Joins with a new address through the sign-up screen; ends on "verified". */
export async function joinWithEmail(page: Page, email = newStudentEmail()): Promise<string> {
  await page.goto("/signup");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(page.getByRole("heading", { name: "Check your inbox." })).toBeVisible();
  await enterCode(page, await latestCode(email));
  await expect(
    page.getByRole("heading", { name: "Your campus account is verified." }),
  ).toBeVisible();
  return email;
}

/** From "Your campus account is verified." to the full-screen check camera. */
export async function startHumanCheck(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Show us you're real" })).toBeVisible();
  await page.getByRole("button", { name: "Start the check" }).click();
  await expect(page.getByText("Live check", { exact: true })).toBeVisible();
}

/**
 * From "Your campus account is verified." through the human check to
 * onboarding. The E2E API runs the local-development liveness provider; the
 * server still creates, decides and records the check.
 */
export async function passHumanCheck(page: Page): Promise<void> {
  await passLiveCheck(page);
  await passCardCheck(page);
}

/** The live check alone: the student lands on the card step. */
export async function passLiveCheck(page: Page): Promise<void> {
  await startHumanCheck(page);
  // The fake camera shows no face, so the moves can't run; the development
  // build offers to finish without the camera, and the server's local
  // stand-in decides. The fake camera can take a while to start when busy.
  await page.getByRole("button", { name: "Finish without the camera (local only)" }).click({ timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "Check passed" })).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Continue" }).click();
}

/** The card step, from where the live check leaves the student. */
export async function passCardCheck(page: Page): Promise<void> {
  // Then the card that says which student: the live check only proved a real
  // person was there. The E2E server's local card reader answers as if the
  // photo were a valid card for this address; the server still decides.
  await expect(page.getByRole("heading", { name: "Which card do you have?" })).toBeVisible({
    timeout: 30_000,
  });
  await page.getByRole("button", { name: /^College ID/ }).click();
  await page.getByTestId("id-card-input").setInputFiles(await photoFile(page, 40, "id-card.jpg"));
  const send = page.getByRole("button", { name: "Check my card" });
  await expect(send).toBeEnabled({ timeout: 60_000 });
  await send.click();

  await expect(page.getByRole("heading", { name: "You're verified." })).toBeVisible({
    timeout: 30_000,
  });
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("button", { name: "Let's go" })).toBeVisible();
}

/**
 * Finishes onboarding through the API, two real photos included (for specs
 * about something else; the onboarding spec answers every question through the
 * UI). Reload afterwards so the app picks the profile up.
 */
export async function createProfile(
  page: Page,
  username: string,
  answers: Record<string, unknown> = {},
): Promise<void> {
  await giveProfilePhotos(page, 2);
  const status = await page.evaluate(async ([handle, overrides]) => {
    const response = await fetch("/v1/profile/onboarding/complete", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Returning Student",
        username: handle,
        birthDate: "2004-05-17",
        identity: "woman",
        program: "Computer Science",
        year: "2nd year",
        semester: "Semester 3",
        graduationYear: String(new Date().getFullYear() + 2),
        city: "Gwalior",
        intention: "slow_burn",
        interests: ["Music", "Coffee", "Books"],
        vibes: ["Calm"],
        campusRhythm: ["Library regular"],
        firstHangout: ["Campus walk"],
        redFlags: ["flaky"],
        prompts: [
          { question: "My ideal Sunday is…", answer: "Chai and a long walk." },
          { question: "I'm surprisingly good at…", answer: "Remembering birthdays." },
        ],
        bio: "Back again, with better playlists.",
        ...overrides,
      }),
    });
    return response.status;
  }, [username, answers] as const);
  expect(status).toBe(201);
}
