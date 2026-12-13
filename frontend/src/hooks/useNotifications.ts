import { useCallback, useEffect, useRef, useState } from "react";
import { describeError } from "@/services/api";
import type { AppNotification } from "@/services/notifications/NotificationService";
import { notificationService } from "@/services";
import { useSignedInUser } from "@/state/useApp";

/**
 * The last list this student was shown, kept in memory while the screen is closed:
 * the next visit starts from it and refreshes behind it, rather than flashing a
 * loader at someone who looked a minute ago. Never stored on the device, and gone
 * when the student signs out.
 */
let remembered: { owner: string; items: AppNotification[]; unread: number } | null = null;

export function forgetNotifications(): void {
  remembered = null;
}

/**
 * The student's notifications, and their unread count.
 *
 * The server generates them from what happened and keeps the read state, so
 * opening the screen on a second device shows the same thing. Marking read is
 * optimistic but puts the badge back if the server refuses. A visit after the
 * first starts from the last list while a fresh one is read; only a first visit
 * shows a loader, and a failed refresh leaves the list as it was.
 */
export function useNotifications() {
  const owner = useSignedInUser().id;
  const last = remembered?.owner === owner ? remembered : null;
  const [items, setItems] = useState<AppNotification[] | null>(last?.items ?? null);
  const [unread, setUnread] = useState(last?.unread ?? 0);
  const [problem, setProblem] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const latest = useRef<{ items: AppNotification[] | null; unread: number }>({
    items: null,
    unread: 0,
  });
  latest.current = { items, unread };
  useEffect(() => {
    if (items) remembered = { owner, items, unread };
  }, [owner, items, unread]);

  useEffect(() => {
    const controller = new AbortController();
    setProblem(null);
    notificationService
      .list(controller.signal)
      .then((page) => {
        if (controller.signal.aborted) return;
        setItems(page.items);
        setUnread(page.unreadCount);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setProblem(describeError(error));
      });
    return () => controller.abort();
  }, [attempt]);

  const retry = useCallback(() => setAttempt((count) => count + 1), []);

  const markRead = useCallback((id: string) => {
    const before = latest.current;
    setItems((current) =>
      (current ?? []).map((item) => (item.id === id ? { ...item, read: true } : item)),
    );
    setUnread((count) => Math.max(0, count - 1));
    notificationService.markRead(id).catch(() => {
      setItems(before.items);
      setUnread(before.unread);
    });
  }, []);

  const markAllRead = useCallback(() => {
    const before = latest.current;
    setItems((current) => (current ?? []).map((item) => ({ ...item, read: true })));
    setUnread(0);
    notificationService.markAllRead().catch(() => {
      setItems(before.items);
      setUnread(before.unread);
    });
  }, []);

  return {
    items,
    unread,
    loading: items === null && problem === null,
    // A list on screen stays, however the refresh behind it went.
    problem: items === null ? problem : null,
    retry,
    markRead,
    markAllRead,
  };
}

/**
 * Just the unread count, for the way in from Profile.
 *
 * A failure leaves it at zero: a badge is not worth an error on a screen that
 * is about something else, and opening Notifications reports it properly.
 */
export function useUnreadNotifications(): number {
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    notificationService
      .unreadCount(controller.signal)
      .then((count) => {
        if (!controller.signal.aborted) setUnread(count);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  return unread;
}
