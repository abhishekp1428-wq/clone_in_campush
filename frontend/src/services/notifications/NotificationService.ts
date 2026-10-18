import type { components } from "@/services/api/schema.gen";

type Schemas = components["schemas"];

/** What a notification is about. */
export type NotificationKind = Schemas["NotificationKind"];

/** One thing that happened while the student was away. */
export interface AppNotification {
  id: string;
  kind: NotificationKind;
  /** What it points at: a match, a Duo, an invitation. */
  sourceId: string;
  title: string;
  body: string;
  /** More than one of the same thing folded together ("3 new messages"). */
  collapsedCount: number;
  read: boolean;
  createdAt: number;
}

export interface NotificationsPage {
  items: AppNotification[];
  unreadCount: number;
}

/**
 * The student's notifications, which the server generates from what actually
 * happened (a match was made, a message arrived, a Duo invitation is waiting).
 * Read state lives on the server too, so it is the same on every device.
 */
export interface NotificationService {
  list(signal?: AbortSignal): Promise<NotificationsPage>;
  unreadCount(signal?: AbortSignal): Promise<number>;
  markRead(id: string): Promise<void>;
  markAllRead(): Promise<void>;
}
