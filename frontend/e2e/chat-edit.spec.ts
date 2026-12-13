// Long press a message to edit or delete it, and the ticks and "Seen" that say
// how far it got. Two students, two browsers, one real conversation.
import type { Page } from "@playwright/test";
import { createProfile } from "./support/auth";
import { uniqueHandle } from "./support/onboarding";
import { grantPlan } from "./support/plans";
import { apiStudent, campusEmail, likeByApi, profileIdOf, signUpByApi } from "./support/students";
import { expect, test } from "./support/test";

const CAMPUS = "e2e-chat.ac.in";

/** Long press: pointer down, wait past the hold, pointer up. */
async function hold(page: Page, text: string): Promise<void> {
  const box = await bubbleFor(page, text).boundingBox();
  if (!box) throw new Error(`no bubble for ${text}`);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
}

/**
 * The bubble for `text`. Its own text includes the time, so match the label —
 * which says "or change" only on the sender's own copy, so this has to accept
 * both to find the same message in either browser.
 */
const bubbleFor = (page: Page, text: string) =>
  page.getByRole("button", { name: new RegExp(`React to (or change )?“${text}`) });

async function send(page: Page, text: string): Promise<void> {
  await page.getByRole("textbox", { name: /^Message / }).fill(text);
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(bubbleFor(page, text)).toBeVisible();
}

test("a message can be edited, taken back, or hidden for one side only", async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const bob = await apiStudent(browser, CAMPUS, { name: "Bob Kapoor", identity: "man" });
  await signUpByApi(page, campusEmail(CAMPUS));
  await createProfile(page, uniqueHandle(), { name: "Alice Rao" });
  // These tests are about editing and taking back, so Alice is a paying student: on Free
  // an edit closes once the message is delivered, which `tests/chat/test_free_message_limits.py`
  // and `DuoChat.test.tsx` cover.
  await grantPlan(page);
  const [aliceId, bobId] = await Promise.all([profileIdOf(page), profileIdOf(bob)]);
  await likeByApi(bob, aliceId);
  const duoId = (await likeByApi(page, bobId)).matchId ?? "";

  await page.goto(`/duo/${duoId}/chat`);
  await send(page, "Meet at 6");

  // One tick: the server has it, Bob's device has not said it does.
  await expect(page.getByText("Sent", { exact: true })).toBeVisible();

  // Bob opens the chat: his device reports delivery, and Alice gets two ticks.
  await bob.goto(`/duo/${duoId}/chat`);
  await expect(bubbleFor(bob, "Meet at 6")).toBeVisible();
  await expect(page.getByText(/^Seen|^Delivered/)).toBeVisible({ timeout: 30_000 });

  // Alice edits it. Bob sees the new words, marked as edited.
  await hold(page, "Meet at 6");
  await page.getByRole("button", { name: "Edit" }).click();
  await page.getByRole("textbox", { name: /^Message / }).fill("Meet at 7");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(bubbleFor(page, "Meet at 7")).toBeVisible();
  await expect(bubbleFor(bob, "Meet at 7")).toBeVisible({ timeout: 30_000 });
  await expect(bob.getByText(/edited/)).toBeVisible();

  // She takes it back for both. Neither sees the words; both see it went.
  await hold(page, "Meet at 7");
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("button", { name: "Delete for everyone" }).click();
  await expect(page.getByText("This message was deleted")).toBeVisible();
  await expect(bob.getByText("This message was deleted")).toBeVisible({ timeout: 30_000 });
  await expect(bubbleFor(bob, "Meet at 7")).toHaveCount(0);
});

test("delete for me leaves the other person's copy alone", async ({ page, browser }) => {
  test.setTimeout(240_000);
  const bob = await apiStudent(browser, CAMPUS, { name: "Bob Kapoor", identity: "man" });
  await signUpByApi(page, campusEmail(CAMPUS));
  await createProfile(page, uniqueHandle(), { name: "Alice Rao" });
  // These tests are about editing and taking back, so Alice is a paying student: on Free
  // an edit closes once the message is delivered, which `tests/chat/test_free_message_limits.py`
  // and `DuoChat.test.tsx` cover.
  await grantPlan(page);
  const [aliceId, bobId] = await Promise.all([profileIdOf(page), profileIdOf(bob)]);
  await likeByApi(bob, aliceId);
  const duoId = (await likeByApi(page, bobId)).matchId ?? "";

  await page.goto(`/duo/${duoId}/chat`);
  await send(page, "Only I lose this");
  await bob.goto(`/duo/${duoId}/chat`);
  await expect(bubbleFor(bob, "Only I lose this")).toBeVisible();

  await hold(page, "Only I lose this");
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("button", { name: "Delete for me" }).click();
  await expect(bubbleFor(page, "Only I lose this")).toHaveCount(0);

  // Bob still has it, with no tombstone: nothing happened on his side.
  await bob.reload();
  await expect(bubbleFor(bob, "Only I lose this")).toBeVisible();
  await expect(bob.getByText("This message was deleted")).toHaveCount(0);
});
