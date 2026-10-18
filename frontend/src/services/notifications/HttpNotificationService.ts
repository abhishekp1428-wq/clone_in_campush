import { api } from "@/services/api";
import type { components } from "@/services/api/schema.gen";
import type {
  AppNotification,
  NotificationService,
  NotificationsPage,
} from "./NotificationService";

type Schemas = components["schemas"];

function toNotification(dto: Schemas["NotificationOut"]): AppNotification {
  return {
    id: dto.id,
    kind: dto.kind,
    sourceId: dto.sourceId,
    title: dto.title,
    body: dto.body,
    collapsedCount: dto.collapsedCount,
    read: dto.read,
    createdAt: Date.parse(dto.createdAt),
  };
}

export class HttpNotificationService implements NotificationService {
  async list(signal?: AbortSignal): Promise<NotificationsPage> {
    const dto = await api.get<Schemas["NotificationsListOut"]>("/v1/notifications", { signal });
    return {
      items: dto.items.map(toNotification),
      unreadCount: dto.unreadCount,
    };
  }

  async unreadCount(signal?: AbortSignal): Promise<number> {
    const dto = await api.get<Schemas["UnreadCountOut"]>("/v1/notifications/unread-count", {
      signal,
    });
    return dto.unreadCount;
  }

  async markRead(id: string): Promise<void> {
    // Setting a flag: a resend lands on the same already-read row.
    await api.post<undefined>(`/v1/notifications/${encodeURIComponent(id)}/read`, undefined, {
      retries: 1,
    });
  }

  async markAllRead(): Promise<void> {
    await api.post<undefined>("/v1/notifications/read-all", undefined, { retries: 1 });
  }
}
