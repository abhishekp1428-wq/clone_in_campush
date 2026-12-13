import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppNotification, NotificationsPage } from "@/services/notifications/NotificationService";

const service = vi.hoisted(() => ({ list: vi.fn(), markRead: vi.fn(), markAllRead: vi.fn() }));
vi.mock("@/services", () => ({ notificationService: service }));

const signedIn = vi.hoisted(() => ({ id: "alice" }));
vi.mock("@/state/useApp", () => ({ useSignedInUser: () => ({ id: signedIn.id }) }));

const note = (id: string, read = false): AppNotification => ({
  id,
  kind: "match",
  sourceId: `source-${id}`,
  title: `Title ${id}`,
  body: "",
  collapsedCount: 1,
  read,
  createdAt: 1,
});
const page = (...ids: string[]): NotificationsPage => ({ items: ids.map((id) => note(id)), unreadCount: ids.length });

/** The hook with nothing remembered, as the app starts. */
async function fresh() {
  vi.resetModules();
  return import("./useNotifications");
}

/** A list request that answers when the test says. */
function slowList() {
  let answer: (value: NotificationsPage) => void = () => undefined;
  service.list.mockReturnValueOnce(new Promise<NotificationsPage>((resolve) => (answer = resolve)));
  return (value: NotificationsPage) => answer(value);
}

beforeEach(() => {
  vi.clearAllMocks();
  signedIn.id = "alice";
});

describe("Notifications", () => {
  it("show a loader on the first visit, and the list when it arrives", async () => {
    const { useNotifications } = await fresh();
    const answer = slowList();
    const { result } = renderHook(() => useNotifications());
    expect(result.current).toMatchObject({ items: null, loading: true });
    answer(page("a", "b"));
    await waitFor(() => expect(result.current.items?.map((item) => item.id)).toEqual(["a", "b"]));
    expect(result.current.loading).toBe(false);
  });

  it("start the next visit from the last list, with no loader, and swap in the fresh one", async () => {
    const { useNotifications } = await fresh();
    service.list.mockResolvedValueOnce(page("a", "b"));
    const first = renderHook(() => useNotifications());
    await waitFor(() => expect(first.result.current.items).toHaveLength(2));
    first.unmount();

    const answer = slowList();
    const second = renderHook(() => useNotifications());
    expect(second.result.current).toMatchObject({ loading: false, unread: 2 });
    expect(second.result.current.items?.map((item) => item.id)).toEqual(["a", "b"]);
    answer(page("c", "a", "b"));
    await waitFor(() => expect(second.result.current.items?.map((item) => item.id)).toEqual(["c", "a", "b"]));
    expect(second.result.current.unread).toBe(3);
  });

  it("keep the list on screen when the refresh behind it fails", async () => {
    const { useNotifications } = await fresh();
    service.list.mockResolvedValueOnce(page("a"));
    const first = renderHook(() => useNotifications());
    await waitFor(() => expect(first.result.current.items).toHaveLength(1));
    first.unmount();

    service.list.mockRejectedValueOnce(new Error("offline"));
    const second = renderHook(() => useNotifications());
    await act(async () => {
      await Promise.resolve();
    });
    expect(second.result.current.problem).toBeNull();
    expect(second.result.current.items).toHaveLength(1);
  });

  it("say so, with Try again, when the first visit's list can't be read", async () => {
    const { useNotifications } = await fresh();
    service.list.mockRejectedValueOnce(new Error("offline"));
    const { result } = renderHook(() => useNotifications());
    await waitFor(() => expect(result.current.problem).not.toBeNull());
    expect(result.current.items).toBeNull();
    service.list.mockResolvedValueOnce(page("a"));
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.items).toHaveLength(1));
    expect(result.current.problem).toBeNull();
  });

  it("remember what was read, so the next visit doesn't show it as new again", async () => {
    const { useNotifications } = await fresh();
    service.list.mockResolvedValueOnce(page("a", "b"));
    service.markRead.mockResolvedValue(undefined);
    const first = renderHook(() => useNotifications());
    await waitFor(() => expect(first.result.current.items).toHaveLength(2));
    act(() => first.result.current.markRead("a"));
    first.unmount();

    service.list.mockReturnValueOnce(new Promise(() => undefined));
    const second = renderHook(() => useNotifications());
    expect(second.result.current.items?.map((item) => item.read)).toEqual([true, false]);
    expect(second.result.current.unread).toBe(1);
  });

  it("are another student's own: nothing carries over to them, or after signing out", async () => {
    const { useNotifications, forgetNotifications } = await fresh();
    service.list.mockResolvedValueOnce(page("a"));
    const first = renderHook(() => useNotifications());
    await waitFor(() => expect(first.result.current.items).toHaveLength(1));
    first.unmount();

    signedIn.id = "bob";
    service.list.mockReturnValueOnce(new Promise(() => undefined));
    const other = renderHook(() => useNotifications());
    expect(other.result.current).toMatchObject({ items: null, loading: true });
    other.unmount();

    signedIn.id = "alice";
    forgetNotifications();
    service.list.mockReturnValueOnce(new Promise(() => undefined));
    const again = renderHook(() => useNotifications());
    expect(again.result.current).toMatchObject({ items: null, loading: true });
  });
});
