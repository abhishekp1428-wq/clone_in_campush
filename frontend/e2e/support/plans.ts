/**
 * A paid plan, granted the way an operator grants one.
 *
 * Free allows one message and one feature use in *total* — that is the
 * paywall, deliberately. So a spec that tests chat or a Duo activity has to be
 * a paying student, or it tests the paywall instead of the feature it names.
 * The swap limit is different: `likes.spec.ts` and `journey.spec.ts` stay on
 * Free precisely so they test the refusal.
 *
 * This runs the real `python -m app.cli plans grant`, the same path an operator
 * uses in production, rather than writing rows behind the app's back.
 */
import { execFileSync } from "node:child_process";
import { expect, type Page } from "@playwright/test";
import { BACKEND_DIR, PYTHON, apiEnv } from "./server";

/** Crush+ : no ceiling on messages or feature uses (`likes_per_period` NULL). */
export const UNLIMITED = "crush_plus_monthly";

/**
 * Gives the student signed in on `page` a paid plan, effective at once.
 *
 * Message and feature-use ceilings are read from the plan when they are spent,
 * so this applies mid-session. Swaps are not: their ceiling is frozen on the
 * period row when it opens, so grant before anything spends a swap if the spec
 * cares about the swap counter.
 */
export async function grantPlan(page: Page, plan: string = UNLIMITED, days = 1): Promise<void> {
  const email = await page.evaluate(async () => {
    const response = await fetch("/v1/me", { credentials: "include" });
    return ((await response.json()) as { email?: string }).email ?? "";
  });
  expect(email, "grantPlan needs a signed-in page").toContain("@");

  const args = [
    "-m",
    "app.cli",
    "plans",
    "grant",
    "--email",
    email,
    "--plan",
    plan,
    "--days",
    String(days),
    "--note",
    "end-to-end test",
  ];
  try {
    execFileSync(PYTHON, args, {
      cwd: BACKEND_DIR,
      env: { ...process.env, ...apiEnv },
      stdio: "pipe",
      encoding: "utf8",
    });
  } catch (cause) {
    const { stdout, stderr } = cause as { stdout?: string; stderr?: string };
    throw new Error(
      `could not grant ${plan} to ${email}:\n${stderr ?? ""}${stdout ?? ""}`.trimEnd(),
    );
  }
}
