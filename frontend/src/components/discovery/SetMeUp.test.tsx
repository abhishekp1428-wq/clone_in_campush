import { act, fireEvent, render, screen } from "@testing-library/react";
import type * as FramerMotion from "framer-motion";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ROUTES } from "@/app/routes";
import { describeSignal, type SharedSignal } from "@/lib/sharedContext";
import type * as Services from "@/services";
import type { DiscoveryCard } from "@/services";
import { ApiError } from "@/services/api";
import { discoveryCard } from "@/test/fixtures";
import type { LikeQuota, PickState, PlanId, SetMeUpPick } from "@/types";
import { SetMeUp } from "./SetMeUp";

const motion = vi.hoisted(() => ({ reduce: true }));
vi.mock("framer-motion", async (importOriginal) => ({
  ...(await importOriginal<typeof FramerMotion>()),
  useReducedMotion: () => motion.reduce,
}));

const server = vi.hoisted(() => ({
  pickState: vi.fn<(signal?: AbortSignal) => Promise<PickState>>(),
  makePick: vi.fn<(key: string) => Promise<PickState>>(),
  swapPacks: vi.fn(() => Promise.resolve([{ id: "pack-5", swaps: 5, pricePaise: 1900 }])),
  current: vi.fn(() => Promise.resolve(null)),
}));
vi.mock("@/services", async (importOriginal) => {
  const real = await importOriginal<typeof Services>();
  return {
    ...real,
    discoveryService: { pickState: server.pickState, makePick: server.makePick },
    paymentService: { swapPacks: server.swapPacks, current: server.current },
  };
});

const toasts = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@/components/ui/use-toast", () => ({ useToast: () => ({ toast: toasts.toast }) }));

const app = vi.hoisted(() => ({
  likeProfile: vi.fn<(...args: unknown[]) => Promise<"liked" | "matched" | "noLikes">>(),
  refreshQuota: vi.fn(),
  plan: "free" as PlanId | null,
  likeQuota: null as LikeQuota | null,
}));
vi.mock("@/state/useApp", () => ({
  useSignedInUser: () => ({ id: "user-1" }),
  useApp: () => ({
    likeProfile: app.likeProfile,
    refreshQuota: app.refreshQuota,
    plan: app.plan,
    likeQuota: app.likeQuota,
    currentUser: null,
  }),
}));

const NEXT = Date.parse("2026-11-30T18:30:00Z");

function signals(): SharedSignal[] {
  const interests = describeSignal("interests", ["Music", "Coffee", "Books"]);
  return interests ? [interests] : [];
}

const card: DiscoveryCard = { ...discoveryCard("0192f5c0-0000-7000-8000-00000000babe", "Kabir"), signals: signals() };

function pick(overrides: Partial<SetMeUpPick> = {}): SetMeUpPick {
  return { card, counts: [214, 41, 9], cost: "swap", liked: false, ...overrides };
}

function state(overrides: Partial<PickState>): PickState {
  return { status: "ready", pick: null, nextAt: NEXT, missing: [], ...overrides };
}

function quota(remaining: number | null, planId: PlanId = "crush_weekly"): LikeQuota {
  return {
    planId,
    allowance: 15,
    used: 0,
    remaining,
    bonus: 0,
    refills: true,
    periodStart: 0,
    periodEnd: NEXT,
    messageCharLimit: null,
  };
}

/** Lets the sheet's requests settle (they resolve as promises). */
async function settle() {
  for (let i = 0; i < 4; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

async function open(props: { onClose?: () => void; onLiked?: () => void } = {}) {
  const onClose = props.onClose ?? vi.fn();
  const onLiked = props.onLiked ?? vi.fn();
  const sheet = (isOpen: boolean) => (
    <MemoryRouter initialEntries={[ROUTES.discover]}>
      <Routes>
        <Route
          path={ROUTES.discover}
          element={<SetMeUp open={isOpen} onClose={onClose} onLiked={onLiked} />}
        />
        <Route path={ROUTES.editProfile} element={<p>Edit profile page</p>} />
        <Route path={ROUTES.plan} element={<p>Plans page</p>} />
      </Routes>
    </MemoryRouter>
  );
  const view = render(sheet(true));
  await settle();
  /** Closes the sheet (as the backdrop or a swipe would) or opens it again. */
  const setOpen = async (isOpen: boolean) => {
    view.rerender(sheet(isOpen));
    await settle();
  };
  return { onClose, onLiked, setOpen };
}

/** A promise the test settles when it chooses. */
function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const LINES = [
  "Looking at 214 students who'd like to see you…",
  "41 share some of your interests…",
  "9 are here for the same thing you are…",
  "Your pick.",
];

beforeEach(() => {
  motion.reduce = true;
  app.plan = "free";
  app.likeQuota = null;
  server.pickState.mockReset();
  server.makePick.mockReset();
  app.likeProfile.mockReset();
  toasts.toast.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("Set me up, before there's enough of you", () => {
  it("lists what's missing and sends the student to Edit profile, without asking for a pick", async () => {
    server.pickState.mockResolvedValue(state({ status: "incomplete", missing: ["photos", "bio", "prompts"] }));
    await open();
    expect(screen.getByRole("heading", { name: "Finish your profile first" })).toBeInTheDocument();
    expect(screen.getByText("Set me up works best when there's enough of you to go on.")).toBeInTheDocument();
    expect(screen.getByText("Add a third photo")).toBeInTheDocument();
    expect(screen.getByText("Write a bio of a few lines")).toBeInTheDocument();
    expect(screen.getByText("Answer 2 prompts")).toBeInTheDocument();
    expect(server.makePick).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Edit profile" }));
    expect(screen.getByText("Edit profile page")).toBeInTheDocument();
  });

  it("lists only what's missing", async () => {
    server.pickState.mockResolvedValue(state({ status: "incomplete", missing: ["bio"] }));
    await open();
    expect(screen.getByText("Write a bio of a few lines")).toBeInTheDocument();
    expect(screen.queryByText("Add a third photo")).not.toBeInTheDocument();
    expect(screen.queryByText("Answer 2 prompts")).not.toBeInTheDocument();
  });
});

describe("the reveal", () => {
  it("makes the pick once, with one key, and shows the server's numbers", async () => {
    server.pickState.mockResolvedValue(state({ status: "ready" }));
    server.makePick.mockResolvedValue(state({ status: "used", pick: pick() }));
    await open();
    expect(server.pickState).toHaveBeenCalledOnce();
    expect(server.makePick).toHaveBeenCalledOnce();
    expect(server.makePick.mock.calls[0]?.[0]).toMatch(/^[0-9a-f-]{36}$/);
    for (const line of LINES) expect(screen.getByText(line)).toBeInTheDocument();
    expect(screen.getByText("Kabir,")).toBeInTheDocument();
  });

  it('says "a few" for a count the server held back', async () => {
    server.pickState.mockResolvedValue(state({ status: "ready" }));
    server.makePick.mockResolvedValue(state({ status: "used", pick: pick({ counts: [null, null, null] }) }));
    await open();
    expect(screen.getByText("Looking at a few students who'd like to see you…")).toBeInTheDocument();
    expect(screen.getByText("A few share some of your interests…")).toBeInTheDocument();
    expect(screen.getByText("A few are here for the same thing you are…")).toBeInTheDocument();
  });

  it("under reduced motion, shows every line and the card at once", async () => {
    server.pickState.mockResolvedValue(state({ status: "ready" }));
    server.makePick.mockResolvedValue(state({ status: "used", pick: pick() }));
    vi.useFakeTimers();
    await open();
    for (const line of LINES) expect(screen.getByText(line)).toBeInTheDocument();
    expect(screen.getByText("Kabir,")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Like" })).toBeInTheDocument();
  });

  it("with motion, types the lines one after another, then lands the card stamped Your pick", async () => {
    motion.reduce = false;
    server.pickState.mockResolvedValue(state({ status: "ready" }));
    server.makePick.mockResolvedValue(state({ status: "used", pick: pick() }));
    vi.useFakeTimers();
    await open();
    expect(screen.getByText(LINES[0] ?? "")).toBeInTheDocument();
    expect(screen.queryByText(LINES[1] ?? "")).not.toBeInTheDocument();
    expect(screen.queryByText("Kabir,")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Like" })).not.toBeInTheDocument();
    act(() => void vi.advanceTimersByTime(700));
    expect(screen.getByText(LINES[1] ?? "")).toBeInTheDocument();
    act(() => void vi.advanceTimersByTime(1400));
    expect(screen.getByText(LINES[3] ?? "")).toBeInTheDocument();
    expect(screen.queryByText("Kabir,")).not.toBeInTheDocument();
    act(() => void vi.advanceTimersByTime(1500));
    expect(screen.getByText("Kabir,")).toBeInTheDocument();
    const stub = screen.getByText("Your pick", { selector: "span" });
    expect(stub.closest(".stub")).toHaveClass("bg-marigold");
    expect(stub.closest(".animate-stamp")).not.toBeNull();
    // Its width is in rem, so it grows with the text; the cap keeps it inside
    // the sheet at Android's 200% text instead of running off both edges.
    expect(stub.closest(".animate-stamp")?.parentElement).toHaveClass("w-[min(13rem,calc(100%-2rem))]");
    expect(screen.getByRole("button", { name: "Like" })).toBeInTheDocument();
  });
});

describe("the pick's buttons", () => {
  async function revealed(p: SetMeUpPick = pick()) {
    server.pickState.mockResolvedValue(state({ status: "ready" }));
    server.makePick.mockResolvedValue(state({ status: "used", pick: p }));
    return open();
  }

  it("likes the pick as the pick, and says so", async () => {
    app.likeProfile.mockResolvedValue("liked");
    const { onLiked } = await revealed();
    fireEvent.click(screen.getByRole("button", { name: "Like" }));
    await settle();
    expect(app.likeProfile).toHaveBeenCalledWith(card.profile, { source: "pick" });
    expect(onLiked).toHaveBeenCalledWith(card, "liked");
    expect(screen.getByText("You liked them")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Like" })).not.toBeInTheDocument();
  });

  it("hands a match to Discover for the Match Moment", async () => {
    app.likeProfile.mockResolvedValue("matched");
    const { onLiked } = await revealed();
    fireEvent.click(screen.getByRole("button", { name: "Like" }));
    await settle();
    expect(onLiked).toHaveBeenCalledWith(card, "matched");
  });

  it("Not now closes without calling anything", async () => {
    const { onClose } = await revealed();
    fireEvent.click(screen.getByRole("button", { name: "Not now" }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(app.likeProfile).not.toHaveBeenCalled();
    expect(server.pickState).toHaveBeenCalledOnce();
    expect(server.makePick).toHaveBeenCalledOnce();
  });

  it('captions Like "Free" when the pick costs nothing', async () => {
    await revealed(pick({ cost: "free" }));
    expect(screen.getByText("Free")).toBeInTheDocument();
    expect(screen.queryByText("Uses 1 swap")).not.toBeInTheDocument();
  });

  it('captions Like "Uses 1 swap" when it costs a swap', async () => {
    app.likeQuota = quota(4);
    await revealed(pick({ cost: "swap" }));
    expect(screen.getByText("Uses 1 swap")).toBeInTheDocument();
  });

  it("out of swaps on a paid plan, says so and offers the swap packs; Not now still works", async () => {
    app.likeQuota = quota(0);
    const { onClose } = await revealed(pick({ cost: "swap" }));
    expect(screen.getByText("Out of swaps")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Like" })).toBeDisabled();
    expect(await screen.findByRole("heading", { name: "Need a few more swaps?" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Not now" }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("turns to the out-of-swaps offer when the server refuses the like", async () => {
    app.likeQuota = quota(1);
    app.likeProfile.mockResolvedValue("noLikes");
    await revealed(pick({ cost: "swap" }));
    fireEvent.click(screen.getByRole("button", { name: "Like" }));
    await settle();
    expect(screen.getByText("Out of swaps")).toBeInTheDocument();
  });

  it("re-reads the state when the pick changed while the sheet was open, and says so plainly", async () => {
    // Picked late in the period, liked after it rolled over: no longer the pick.
    app.likeProfile.mockRejectedValue(
      new ApiError({
        kind: "http",
        status: 409,
        code: "not_your_pick",
        title: "That isn't the person Set me up chose for you.",
      }),
    );
    const asha: DiscoveryCard = { ...discoveryCard("0192f5c0-0000-7000-8000-00000000a5a1", "Asha"), signals: signals() };
    const { onLiked } = await revealed();
    server.pickState.mockResolvedValue(state({ status: "used", pick: pick({ card: asha }) }));
    fireEvent.click(screen.getByRole("button", { name: "Like" }));
    await settle();
    expect(server.pickState).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Your pick changed while this was open.")).toBeInTheDocument();
    expect(screen.getByText("Asha,")).toBeInTheDocument();
    expect(screen.queryByText("Kabir,")).not.toBeInTheDocument();
    expect(toasts.toast).not.toHaveBeenCalled();
    expect(onLiked).not.toHaveBeenCalled();
    // The new pick can be liked as usual.
    expect(screen.getByRole("button", { name: "Like" })).toBeEnabled();
  });

  it("still words any other failed like as a toast", async () => {
    app.likeProfile.mockRejectedValue(
      new ApiError({ kind: "network", status: 0, code: "network_error", title: "offline" }),
    );
    await revealed();
    fireEvent.click(screen.getByRole("button", { name: "Like" }));
    await settle();
    expect(toasts.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Couldn't send that like" }));
    expect(server.pickState).toHaveBeenCalledOnce();
    expect(screen.queryByText("Your pick changed while this was open.")).not.toBeInTheDocument();
  });

  it('shows "You liked them" instead of the buttons when they already did', async () => {
    await revealed(pick({ liked: true }));
    expect(screen.getByText("You liked them")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Like" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Not now" })).not.toBeInTheDocument();
  });
});

describe("closing and opening again", () => {
  function revealed() {
    server.pickState.mockResolvedValue(state({ status: "ready" }));
    server.makePick.mockResolvedValue(state({ status: "used", pick: pick() }));
    return open();
  }

  it("keeps Not now still while a like is on its way", async () => {
    app.likeProfile.mockReturnValue(new Promise(() => undefined));
    await revealed();
    fireEvent.click(screen.getByRole("button", { name: "Like" }));
    expect(screen.getByRole("button", { name: "Not now" })).toBeDisabled();
  });

  it.each(["matched", "liked"] as const)(
    "still hands Discover a like (%s) that lands after the sheet was closed",
    async (outcome) => {
      const like = deferred<"liked" | "matched" | "noLikes">();
      app.likeProfile.mockReturnValue(like.promise);
      const { onLiked, setOpen } = await revealed();
      fireEvent.click(screen.getByRole("button", { name: "Like" }));
      await setOpen(false);
      await act(async () => {
        like.resolve(outcome);
        await like.promise;
      });
      expect(onLiked).toHaveBeenCalledWith(card, outcome);
    },
  );

  it("never lets a pick from an earlier opening land on this one", async () => {
    const earlier = deferred<PickState>();
    const asha: DiscoveryCard = { ...discoveryCard("0192f5c0-0000-7000-8000-0000000a5a00", "Asha"), signals: signals() };
    server.pickState.mockResolvedValue(state({ status: "ready" }));
    server.makePick
      .mockReturnValueOnce(earlier.promise)
      .mockResolvedValueOnce(state({ status: "used", pick: pick() }));
    const { setOpen } = await open();
    expect(server.makePick).toHaveBeenCalledOnce();
    await setOpen(false);
    await setOpen(true);
    expect(server.pickState).toHaveBeenCalledTimes(2);
    expect(server.makePick).toHaveBeenCalledTimes(2);
    // Each opening is its own tap, with its own key.
    expect(server.makePick.mock.calls[1]?.[0]).not.toBe(server.makePick.mock.calls[0]?.[0]);
    expect(screen.getByText("Kabir,")).toBeInTheDocument();
    await act(async () => {
      earlier.resolve(state({ status: "used", pick: pick({ card: asha }) }));
      await earlier.promise;
    });
    expect(screen.queryByText("Asha,")).not.toBeInTheDocument();
    expect(screen.getByText("Kabir,")).toBeInTheDocument();
  });

  it("opens again on a clean sheet, never last time's card", async () => {
    const { setOpen } = await revealed();
    expect(screen.getByText("Kabir,")).toBeInTheDocument();
    await setOpen(false);
    server.pickState.mockReturnValue(new Promise(() => undefined));
    await setOpen(true);
    expect(screen.queryByText("Kabir,")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Checking your pick…");
  });
});

describe("a pick already made this period", () => {
  // The day comes from the server's nextAt, in India time, never from the plan's name.
  const SATURDAY = Date.parse("2026-11-28T10:00:00Z"); // 15:30 in India
  const SUNDAY_NIGHT = Date.parse("2026-11-29T17:00:00Z"); // 22:30 in India
  const SUNDAY_MIDNIGHT = Date.parse("2026-11-28T18:30:00Z"); // 00:00 Sunday in India
  const MONDAY_MIDNIGHT = Date.parse("2026-11-29T18:30:00Z"); // 00:00 Monday in India

  function at(now: number) {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(now);
  }

  it("shows the stored pick without the reveal, and when the next one comes (Free)", async () => {
    at(SATURDAY);
    server.pickState.mockResolvedValue(state({ status: "used", pick: pick(), nextAt: MONDAY_MIDNIGHT }));
    await open();
    expect(server.makePick).not.toHaveBeenCalled();
    expect(screen.getByText("Kabir,")).toBeInTheDocument();
    expect(screen.queryByText(LINES[0] ?? "")).not.toBeInTheDocument();
    expect(screen.getByText("Your next pick is ready Monday.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "Crush+ sets you up every day." }));
    expect(screen.getByText("Plans page")).toBeInTheDocument();
  });

  it("on a Sunday night, Free's next pick is tomorrow", async () => {
    at(SUNDAY_NIGHT);
    server.pickState.mockResolvedValue(state({ status: "used", pick: pick(), nextAt: MONDAY_MIDNIGHT }));
    await open();
    expect(screen.getByText("Your next pick is ready tomorrow.")).toBeInTheDocument();
    expect(screen.getByText("Crush+ sets you up every day.")).toBeInTheDocument();
  });

  it("on Crush+, the next one is tomorrow, with nothing to upgrade to", async () => {
    at(SATURDAY);
    app.plan = "crush_plus_monthly";
    server.pickState.mockResolvedValue(state({ status: "used", pick: pick(), nextAt: SUNDAY_MIDNIGHT }));
    await open();
    expect(screen.getByText("Your next pick is ready tomorrow.")).toBeInTheDocument();
    expect(screen.queryByText("Crush+ sets you up every day.")).not.toBeInTheDocument();
  });

  it("on Crush, Monday and the Crush+ line", async () => {
    at(SATURDAY);
    app.plan = "crush_weekly";
    server.pickState.mockResolvedValue(state({ status: "used", pick: null, nextAt: MONDAY_MIDNIGHT }));
    await open();
    expect(screen.getByText("Your next pick is ready Monday.")).toBeInTheDocument();
    expect(screen.getByText("Crush+ sets you up every day.")).toBeInTheDocument();
  });

  it("says when the next one comes even before the plan is known, without the Crush+ line", async () => {
    at(SATURDAY);
    app.plan = null;
    server.pickState.mockResolvedValue(state({ status: "used", pick: pick(), nextAt: MONDAY_MIDNIGHT }));
    await open();
    expect(screen.getByText("Your next pick is ready Monday.")).toBeInTheDocument();
    expect(screen.queryByText("Crush+ sets you up every day.")).not.toBeInTheDocument();
  });
});

describe("when nobody fits, or something fails", () => {
  it("says nobody new fits, and the pick is still theirs", async () => {
    server.pickState.mockResolvedValue(state({ status: "ready" }));
    server.makePick.mockResolvedValue(state({ status: "none" }));
    await open();
    expect(
      screen.getByText(
        "Nobody new fits right now. Your pick is still yours: try again when more of campus joins.",
      ),
    ).toBeInTheDocument();
  });

  it("asks again for the state when reading it failed", async () => {
    server.pickState
      .mockRejectedValueOnce(new ApiError({ kind: "network", status: 0, code: "network_error", title: "offline" }))
      .mockResolvedValueOnce(state({ status: "used", pick: pick() }));
    await open();
    expect(screen.getByRole("alert")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await settle();
    expect(server.pickState).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Kabir,")).toBeInTheDocument();
  });

  it("retries a failed pick with the same key, so a retried tap is one pick", async () => {
    server.pickState.mockResolvedValue(state({ status: "ready" }));
    server.makePick
      .mockRejectedValueOnce(new ApiError({ kind: "network", status: 0, code: "network_error", title: "offline" }))
      .mockResolvedValueOnce(state({ status: "used", pick: pick() }));
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await settle();
    expect(server.pickState).toHaveBeenCalledOnce();
    expect(server.makePick).toHaveBeenCalledTimes(2);
    expect(server.makePick.mock.calls[1]?.[0]).toBe(server.makePick.mock.calls[0]?.[0]);
    expect(screen.getByText("Kabir,")).toBeInTheDocument();
  });
});
