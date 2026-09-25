// Helpers for the sign-in specs: unique addresses and reading codes from Mailpit.
import { expect, type Page } from "@playwright/test";

const MAILPIT_API = process.env.E2E_MAILPIT_API ?? "http://localhost:8025/api/v1";

interface MailpitSummary {
  Subject: string;
}

/** A fresh address on the campus domain (Mailpit accepts any recipient). */
export function newStudentEmail(): string {
  const unique = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  return `e2e-${unique}@mitsgwl.ac.in`;
}

/** Everything Mailpit received for `to`, newest first. */
export async function mailFor(to: string): Promise<MailpitSummary[]> {
  const url = `${MAILPIT_API}/search?query=${encodeURIComponent(`to:"${to}"`)}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Mailpit search failed: ${response.status}`);
  const body = (await response.json()) as { messages: MailpitSummary[] };
  return body.messages;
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
        const match = messages[0]?.Subject.match(/^(\d{6}) is your Campus Crush code$/);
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
  await page.getByLabel("College email").fill(email);
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(page.getByRole("heading", { name: "Check your inbox." })).toBeVisible();
  await enterCode(page, await latestCode(email));
  await expect(
    page.getByRole("heading", { name: "Your campus account is verified." }),
  ).toBeVisible();
  return email;
}

/**
 * From "Your campus account is verified." through the human check to
 * onboarding. The E2E API runs the local-development liveness provider; the
 * server still creates, decides and records the check.
 */
export async function passHumanCheck(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "One quick check." })).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("Local development check")).toBeVisible();
  await page.getByRole("button", { name: "Finish check" }).click();
  await expect(page.getByRole("heading", { name: "You're verified." })).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("button", { name: "Let's go" })).toBeVisible();
}

/** The signed-in student's server id, as the app sees it. */
export async function sessionUserId(page: Page): Promise<string> {
  const session = await page.evaluate(async () => {
    const response = await fetch("/v1/auth/session", { credentials: "include" });
    return (await response.json()) as { authenticated: boolean; user: { id: string } | null };
  });
  if (!session.authenticated || !session.user) throw new Error("not signed in");
  return session.user.id;
}
