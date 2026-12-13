import { MessageCircleHeart } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { duoChatPath, ROUTES } from "@/app/routes";
import { ChatRequests } from "@/components/chat/ChatRequests";
import { DeletedAccountRow } from "@/components/duo/DeletedAccountRow";
import { Verified } from "@/components/ui/Bits";
import { EmptyState, Skeleton } from "@/components/ui/Feedback";
import { Photo } from "@/components/ui/Photo";
import { formatListTime } from "@/lib/date";
import { duoAttention, lastMessageOf, matchSections } from "@/lib/duo";
import { cn } from "@/lib/utils";
import { profileCache } from "@/services";
import { useApp } from "@/state/useApp";
import type { DiscoveryProfile, Duo } from "@/types";

interface Conversation {
  duo: Duo;
  /** Null when they deleted their account: the row says so and doesn't open. */
  profile: DiscoveryProfile | null;
  last: { from: string; text: string; time: number } | null;
  unread: boolean;
}

/**
 * Every conversation, in one place, opening straight into the chat.
 *
 * Talking used to live three taps deep: Matches, then the match, then the Duo,
 * then chat. For the thing students do most often that is three chances to lose
 * interest, so it has the tab Confessions used to hold, and a row here goes
 * directly to the messages rather than to the Duo's front page.
 *
 * Matches keeps what it is for: people who said yes to each other and haven't
 * spoken yet. The moment a word is exchanged, the conversation belongs here.
 */
export default function Chats() {
  const navigate = useNavigate();
  const { duos, refreshMatches, clock, deletedPartnerDuos } = useApp();

  // Having no conversations is an answer, not a wait. Treating an empty list
  // as "still loading" left anyone without chats watching four grey bars
  // forever, which is what this screen looked like for every new student.
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    let alive = true;
    refreshMatches()
      .catch(() => undefined)
      .finally(() => {
        if (alive) setAsked(true);
      });
    return () => {
      alive = false;
    };
  }, [refreshMatches]);

  const conversations = useMemo<Conversation[]>(() => {
    const sections = matchSections(duos);
    // Anything being talked in, and anything being done together — a Duo
    // playing a game is a conversation too.
    return [...sections.conversations, ...sections.activeDuos]
      .flatMap((duo) => {
        const gone = deletedPartnerDuos.has(duo.id);
        const profile = gone ? null : profileCache.get(duo.profileId);
        if (!gone && !profile) return [];
        const last = lastMessageOf(duo);
        return [
          {
            duo,
            profile: profile ?? null,
            last,
            unread: duoAttention(duo, clock).unreadMessages > 0 && !duo.muted,
          },
        ];
      })
      .sort((a, b) => (b.last?.time ?? 0) - (a.last?.time ?? 0));
  }, [duos, clock, deletedPartnerDuos]);

  const waiting = !asked && duos.length === 0;

  return (
    <div className="px-5 pt-[max(1.25rem,calc(env(safe-area-inset-top)+0.75rem))]">
      <h1 className="font-display text-[1.75rem] leading-none">Chats</h1>

      {/* Above the conversations, because it is the only thing here waiting
          on an answer. */}
      <ChatRequests onAccepted={() => void refreshMatches()} />

      {waiting ? (
        <ChatsSkeleton />
      ) : conversations.length === 0 ? (
        <EmptyState
          icon={MessageCircleHeart}
          title="No conversations yet."
          body="When you match with someone, say something — it lands here."
          action={
            <button
              type="button"
              onClick={() => navigate(ROUTES.matches)}
              className="min-h-11 rounded-full bg-foreground px-5 text-sm font-semibold text-background tap"
            >
              See your matches
            </button>
          }
        />
      ) : (
        <ul className="mt-4 -mx-2">
          {conversations.map(({ duo, profile, last, unread }) =>
            profile === null ? (
              <li key={duo.id}>
                <DeletedAccountRow />
              </li>
            ) : (
              <li key={duo.id}>
                <button
                  type="button"
                  onClick={() => navigate(duoChatPath(duo.id))}
                  className="flex min-h-16 w-full items-center gap-3 rounded-2xl px-2 py-2.5 text-left transition hover:bg-card"
                >
                  <Photo
                    src={profile.thumbnails[0]}
                    alt=""
                    loading="lazy"
                    frameClassName="h-13 w-13 shrink-0 rounded-full"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span
                        className={cn(
                          "truncate",
                          unread ? "font-semibold" : "font-medium",
                        )}
                      >
                        {profile.name}
                      </span>
                      {profile.verified && <Verified size={13} />}
                      {last && (
                        <span className="ml-auto shrink-0 text-[0.77rem] text-muted-foreground">
                          {formatListTime(last.time)}
                        </span>
                      )}
                    </span>
                    <span className="mt-0.5 flex items-center gap-2">
                      <span
                        className={cn(
                          "min-w-0 flex-1 truncate text-sm",
                          unread
                            ? "font-medium text-foreground"
                            : "text-muted-foreground",
                        )}
                      >
                        {last ? (
                          <>
                            {last.from === "me" ? "You: " : ""}
                            {last.text}
                          </>
                        ) : (
                          "Say hello"
                        )}
                      </span>
                      {unread && (
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full bg-primary"
                          aria-label="Unread"
                        />
                      )}
                    </span>
                  </span>
                </button>
              </li>
            ),
          )}
        </ul>
      )}
    </div>
  );
}

function ChatsSkeleton() {
  return (
    <div className="mt-6 space-y-3" role="status" aria-label="Loading chats">
      {[0, 1, 2, 3].map((row) => (
        <div key={row} className="flex items-center gap-3">
          <Skeleton className="h-13 w-13 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-3 w-28 rounded-full" />
            <Skeleton className="h-3 w-44 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}
