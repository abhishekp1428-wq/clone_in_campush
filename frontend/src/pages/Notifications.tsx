import { motion } from "framer-motion";
import { ArrowLeft, Bell, CalendarHeart, Heart, MessageCircle, Sparkles } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { duoPath, ROUTES } from "@/app/routes";
import { EmptyState, Skeleton } from "@/components/ui/Feedback";
import { useBackNavigation } from "@/hooks/useBackNavigation";
import { useNotifications } from "@/hooks/useNotifications";
import { formatTimeAgo } from "@/lib/date";
import { SPRING } from "@/lib/motion";
import type { NotificationKind } from "@/services/notifications/NotificationService";
import type { DuoId } from "@/types";

const ICONS: Readonly<Record<NotificationKind, LucideIcon>> = {
  match: Sparkles,
  like: Heart,
  message: MessageCircle,
  invitation: CalendarHeart,
  moment: Heart,
};

/** Where tapping a notification goes, when it points somewhere. */
function destinationOf(kind: NotificationKind, sourceId: string): string | null {
  switch (kind) {
    case "match":
    case "message":
    case "invitation":
    case "moment":
      // All four happen inside a Duo, whose id is its match's id.
      return sourceId ? duoPath(sourceId as DuoId) : null;
    case "like":
      // Who liked you is deliberately not named here: it's behind Likes You.
      return ROUTES.matches;
  }
}

/**
 * Everything that happened while the student was away.
 *
 * Reached from Profile rather than the bottom bar: Discover, Matches and
 * Profile are the whole of the navigation, and a feed does not belong beside
 * them. The server generates each notification from something that really
 * happened and keeps the read state, so this screen only shows and marks.
 */
export default function Notifications() {
  const navigate = useNavigate();
  const back = useBackNavigation(ROUTES.profile);
  const { items, unread, loading, problem, retry, markRead, markAllRead } = useNotifications();

  const open = (id: string, kind: NotificationKind, sourceId: string, read: boolean) => {
    if (!read) markRead(id);
    const to = destinationOf(kind, sourceId);
    if (to) navigate(to);
  };

  return (
    <div className="min-h-app bg-background">
      <div className="sticky top-0 z-10 flex items-center gap-3 border-b border-border bg-background/[0.97] px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3">
        <button
          type="button"
          onClick={back}
          aria-label="Back"
          className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-card tap"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <h1 className="flex-1 font-display text-lg">Notifications</h1>
        {unread > 0 && (
          <button
            type="button"
            onClick={markAllRead}
            className="rounded-xl px-2.5 py-1.5 text-xs font-medium text-primary-ink transition hover:bg-card tap"
          >
            Mark all read
          </button>
        )}
      </div>

      <div className="mx-auto max-w-md px-4 py-4">
        {loading ? (
          <div className="space-y-3" role="status" aria-label="Loading notifications">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-20 w-full rounded-2xl" />
            ))}
          </div>
        ) : problem !== null ? (
          <div className="rounded-2xl bg-card p-5 text-center ring-1 ring-border" role="alert">
            <p className="text-sm">{problem}</p>
            <button
              type="button"
              onClick={retry}
              className="mt-4 rounded-xl bg-card px-4 py-2 text-sm font-medium ring-1 ring-border transition hover:bg-background tap"
            >
              Try again
            </button>
          </div>
        ) : (items ?? []).length === 0 ? (
          <div className="mt-8">
            <EmptyState
              icon={Bell}
              title="Nothing new."
              body="Matches, messages and Duo invitations show up here."
            />
          </div>
        ) : (
          <ul className="space-y-2.5">
            {(items ?? []).map((item, index) => {
              const Icon = ICONS[item.kind];
              return (
                <motion.li
                  key={item.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ ...SPRING.soft, delay: Math.min(index, 6) * 0.03 }}
                >
                  <button
                    type="button"
                    onClick={() => open(item.id, item.kind, item.sourceId, item.read)}
                    className={`flex w-full items-start gap-3 rounded-2xl p-3.5 text-left ring-1 transition tap ${
                      item.read
                        ? "bg-card ring-border"
                        : "bg-primary/[0.07] ring-primary/25"
                    }`}
                  >
                    <span
                      aria-hidden
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/12 text-primary-ink"
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="truncate text-sm font-semibold">{item.title}</span>
                        {!item.read && (
                          <span
                            aria-label="Unread"
                            className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary"
                          />
                        )}
                      </span>
                      <span className="mt-0.5 block text-[0.8rem] text-muted-foreground">
                        {item.body}
                        {item.collapsedCount > 1 && ` · ${item.collapsedCount} in all`}
                      </span>
                      <span className="mt-1 block text-[0.7rem] text-muted-foreground">
                        {formatTimeAgo(item.createdAt, Date.now())}
                      </span>
                    </span>
                  </button>
                </motion.li>
              );
            })}
          </ul>
        )}
        <div className="h-6" />
      </div>
    </div>
  );
}
