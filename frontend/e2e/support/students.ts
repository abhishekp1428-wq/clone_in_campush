// Students made through the API alone, for specs that need several quickly: the
// same sign-up, live check, photos and onboarding the app uses, without
// clicking through them (the sign-up, verification and onboarding specs do that).
import { expect, type Browser, type Page } from "@playwright/test";
import { createProfile, latestCode } from "./auth";
import { uniqueHandle } from "./onboarding";
import { makeHermetic } from "./test";

/** A fresh address on `domain` (a campus the E2E server knows). */
export const campusEmail = (domain: string) =>
  `e2e-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}@${domain}`;

/** A JSON POST from the page, as the app sends it (its origin, its cookies). */
async function post<T>(page: Page, path: string, body?: unknown): Promise<T> {
  const { status, json } = await page.evaluate(
    async ([url, payload]) => {
      const response = await fetch(url, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: payload === undefined ? undefined : JSON.stringify(payload),
      });
      return { status: response.status, json: (await response.json()) as unknown };
    },
    [path, body] as const,
  );
  expect(status, `${path} answered ${status}: ${JSON.stringify(json)}`).toBeLessThan(300);
  return json as T;
}

/** Signs `page` up as a new student on `email`'s campus and passes the live check. */
export async function signUpByApi(page: Page, email: string): Promise<void> {
  await page.goto("/help"); // any page of the app: the API calls need its origin
  const { challengeId } = await post<{ challengeId: string }>(page, "/v1/auth/email/start", { email });
  await post(page, "/v1/auth/email/verify", { challengeId, code: await latestCode(email) });
  // The E2E server runs the local-development liveness provider; the server
  // still starts, decides and records the check.
  const { id } = await post<{ id: string }>(page, "/v1/verification/liveness/sessions");
  const result = await post<{ humanVerified: boolean }>(
    page,
    `/v1/verification/liveness/sessions/${id}/result`,
  );
  expect(result.humanVerified).toBe(true);
}

/** A new student on `domain` with a finished profile (two real photos), in a browser of their own. */
export async function apiStudent(
  browser: Browser,
  domain: string,
  answers: Record<string, unknown> = {},
): Promise<Page> {
  const context = await browser.newContext();
  await makeHermetic(context);
  const page = await context.newPage();
  await signUpByApi(page, campusEmail(domain));
  await createProfile(page, uniqueHandle(), answers);
  return page;
}

/** The student's public profile id (what other students' likes and blocks name). */
export async function profileIdOf(page: Page): Promise<string> {
  return page.evaluate(async () => {
    const own = (await (await fetch("/v1/profile/me", { credentials: "include" })).json()) as {
      username: string;
    };
    const response = await fetch(`/v1/profiles/${encodeURIComponent(own.username)}`, {
      credentials: "include",
    });
    return ((await response.json()) as { id: string }).id;
  });
}

/** Likes someone straight through the API (as the app does, one key per like). */
export async function likeByApi(
  page: Page,
  profileId: string,
): Promise<{ outcome: string; matchId: string | null }> {
  const { status, body } = await page.evaluate(async (id) => {
    const response = await fetch("/v1/likes", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
      body: JSON.stringify({ profileId: id }),
    });
    return { status: response.status, body: (await response.json()) as unknown };
  }, profileId);
  expect(status, `like answered ${status}: ${JSON.stringify(body)}`).toBe(200);
  return body as { outcome: string; matchId: string | null };
}

/** Blocks someone straight through the API. */
export async function blockByApi(page: Page, profileId: string): Promise<void> {
  const status = await page.evaluate(async (id) => {
    const response = await fetch("/v1/blocks", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ profileId: id }),
    });
    return response.status;
  }, profileId);
  expect(status).toBe(204);
}

/** Invites the other member of a Duo to a room (or a game in it) straight through the API. */
export async function inviteByApi(
  page: Page,
  duoId: string,
  room: string,
  activity: string | null = null,
): Promise<void> {
  const status = await page.evaluate(
    async ([id, body]) => {
      const response = await fetch(`/v1/duos/${encodeURIComponent(id)}/invitations`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
        body: JSON.stringify(body),
      });
      return response.status;
    },
    [duoId, { room, activity }] as const,
  );
  expect(status, `invitation answered ${status}`).toBeLessThan(300);
}
