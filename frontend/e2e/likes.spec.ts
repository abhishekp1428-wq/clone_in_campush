// Phase 10 milestone: likes belong to the server. A Free student has 7 swaps,
// once (and every student here has 2 more, the bonus for an approved card); the
// server refuses the next and saves nothing, whatever the browser's storage
// says; a like back is a match for both students, and costs nothing.
import type { Page } from "@playwright/test";
import { createProfile } from "./support/auth";
import { uniqueHandle } from "./support/onboarding";
import { apiStudent, campusEmail, signUpByApi } from "./support/students";
import { expect, test } from "./support/test";

/** The spec's own campus (added by the E2E server), so only its students meet. */
const CAMPUS = "e2e-likes.ac.in";

// Everyone else shares little with Alice and Bob, so each is the other's first card.
const OTHERS = {
  program: "Civil",
  interests: ["Gaming", "Art", "Fashion"],
  vibes: ["Social"],
  campusRhythm: ["Hostel chill"],
  firstHangout: ["Food hunt"],
  intention: "casual_dating",
};
// More of them than a Free student has swaps, so the deck still holds a card
// once the last swap is gone — that is what the refusal at the end is about.
// Exactly as many, and the deck simply runs out, which is a different screen.
const OTHER_NAMES = [
  "Dev Sharma",
  "Isha Nair",
  "Kiran Das",
  "Meera Iyer",
  "Nikhil Rao",
  "Priya Sen",
  "Rohan Gupta",
  "Sana Qureshi",
  "Tarun Bose",
  "Uma Pillai",
  "Varun Mehta",
];
/** Free's 7 swaps plus the card's 2 bonus swaps. */
const SWAPS = 9;

/** The card on top of the deck (its label names them and says why they're there). */
const topCard = (page: Page) => page.getByLabel(/Why you're seeing them:/).first();
/** Discover's likes counter, which shows the server's count. */
const likesLeft = (page: Page, label: string) =>
  page.getByRole("button", { name: label, exact: true });
// A swap is what a like spends; "Likes you" keeps its own name.
const leftLabel = (left: number) =>
  left === 0 ? "No swaps left" : `${left} ${left === 1 ? "swap" : "swaps"}`;

async function openDiscover(page: Page) {
  await page.goto("/discover");
  await expect(page.getByRole("heading", { name: "Discover" })).toBeVisible();
}

interface LikeAnswer {
  status: number;
  outcome: string;
  quota: { planId: string; allowance: number; used: number; remaining: number };
  stillInFeed: boolean;
}

/** Likes the first person in the feed straight through the API, as a modified app could. */
function likeAroundTheApp(page: Page): Promise<LikeAnswer> {
  return page.evaluate(async () => {
    interface Feed {
      items: { profile: { id: string } }[];
    }
    const feed = async () =>
      (await (await fetch("/v1/discovery/feed", { credentials: "include" })).json()) as Feed;
    const id = (await feed()).items[0]?.profile.id;
    if (!id) throw new Error("nobody left in the feed");
    const response = await fetch("/v1/likes", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
      body: JSON.stringify({ profileId: id }),
    });
    const body = (await response.json()) as Omit<LikeAnswer, "status" | "stillInFeed">;
    const stillInFeed = (await feed()).items.some((item) => item.profile.id === id);
    return { status: response.status, ...body, stillInFeed };
  });
}

test("Free has 7 swaps (and the card's 2), the server refuses the next, and a like back is a free match", async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const [bob, ...others] = await Promise.all([
    apiStudent(browser, CAMPUS, { name: "Bob Kapoor", identity: "man", interests: ["Music", "Books", "Food"] }),
    ...OTHER_NAMES.map((name) => apiStudent(browser, CAMPUS, { name, ...OTHERS })),
  ]);
  await signUpByApi(page, campusEmail(CAMPUS));
  await createProfile(page, uniqueHandle(), { name: "Alice Rao" });

  // Bob likes Alice (in his own browser): one of his 7 is spent.
  await openDiscover(bob);
  await expect(likesLeft(bob, leftLabel(SWAPS))).toBeVisible();
  await expect(topCard(bob)).toHaveAccessibleName(/^Alice Rao, /, { timeout: 20_000 });
  await bob.getByRole("button", { name: "Like", exact: true }).click();
  await expect(likesLeft(bob, leftLabel(SWAPS - 1))).toBeVisible();

  // Alice likes Bob back: the server makes the match, and she sees the moment.
  await openDiscover(page);
  await expect(likesLeft(page, leftLabel(SWAPS))).toBeVisible();
  await expect(topCard(page)).toHaveAccessibleName(/^Bob Kapoor, /, { timeout: 20_000 });
  await page.getByRole("button", { name: "Like", exact: true }).click();
  await expect(page.getByRole("heading", { name: "You matched." })).toBeVisible();
  await page.getByRole("button", { name: "Keep discovering" }).click();
  // Bob had already said yes, so answering him spent nothing.
  await expect(likesLeft(page, leftLabel(SWAPS))).toBeVisible();

  // Her swaps go one at a time, as the server counts them.
  for (let left = SWAPS - 1; left >= 0; left--) {
    await expect(topCard(page)).toHaveAccessibleName(new RegExp(`^(${OTHER_NAMES.join("|")}), `));
    await page.getByRole("button", { name: "Like", exact: true }).click();
    await expect(likesLeft(page, leftLabel(left))).toBeVisible();
  }

  // The next: the app says so, and the card stays.
  const refused = topCard(page);
  await expect(refused).toBeVisible();
  await page.getByRole("button", { name: "Like (no swaps left)" }).click();
  await expect(page.getByText("You're out of swaps for now.")).toBeVisible();
  await page.getByRole("button", { name: "Keep browsing" }).click();
  await expect(topCard(page)).toBeVisible();

  // Going around the app changes nothing: the server refuses and saves nothing.
  const around = await likeAroundTheApp(page);
  expect(around).toMatchObject({
    status: 200,
    outcome: "no_likes",
    quota: { planId: "free", allowance: 7, used: 7, remaining: 0 },
    stillInFeed: true,
  });

  // Nor does wiping this browser's storage: the count is the server's.
  await page.evaluate(() => localStorage.clear());
  await openDiscover(page);
  await expect(likesLeft(page, leftLabel(0))).toBeVisible();

  // The match is the server's too: both see it in Matches.
  await page.goto("/matches");
  await expect(page.getByRole("button", { name: /^Bob Kapoor, \d+\..*Open Duo$/ })).toBeVisible();
  await bob.goto("/matches");
  await expect(bob.getByRole("button", { name: /^Alice Rao, \d+\..*Open Duo$/ })).toBeVisible();

  await Promise.all([bob, ...others].map((student) => student.context().close()));
});
