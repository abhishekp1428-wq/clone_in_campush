import { ArrowRight, MessageCircle, Sparkles } from "lucide-react";
import { Photo } from "@/components/ui/Photo";
import { formatListTime } from "@/lib/date";
import { lastMessageOf } from "@/lib/duo";
import { cn } from "@/lib/utils";
import type { Duo, DuoParticipant } from "@/types";

/** "Your conversation": one part of the Duo, never the whole of it. */
export function ConversationPreview({
  duo,
  partner,
  typing,
  unread,
  onOpen,
}: {
  duo: Duo;
  partner: DuoParticipant;
  typing: boolean;
  unread: number;
  onOpen: () => void;
}) {
  const last = lastMessageOf(duo);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="block w-full rounded-[1.4rem] bg-card/90 p-4 text-left ring-1 ring-border transition hover:ring-foreground/20 tap"
    >
      {last ? (
        <span className="flex items-center gap-3">
          <Photo src={partner.photo} alt="" frameClassName="h-11 w-11 shrink-0 rounded-full" />
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2">
              <span className={cn("truncate text-sm", unread > 0 ? "font-semibold" : "font-medium")}>
                {partner.name}
              </span>
              <span className="ml-auto shrink-0 text-[0.75rem] text-muted-foreground">
                {formatListTime(last.time)}
              </span>
            </span>
            <span className="mt-0.5 flex items-center gap-2">
              <span
                className={cn(
                  "min-w-0 flex-1 truncate text-[0.85rem]",
                  typing ? "italic text-primary-ink" : unread > 0 ? "text-foreground" : "text-muted-foreground",
                )}
              >
                {typing ? "typing…" : `${last.from === "me" ? "You: " : ""}${last.text}`}
              </span>
              {unread > 0 && (
                <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-primary-strong px-1.5 text-[0.75rem] font-bold text-primary-foreground">
                  {unread}
                </span>
              )}
            </span>
          </span>
        </span>
      ) : (
        <span className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-accent text-plum">
            <MessageCircle className="h-[1.1rem] w-[1.1rem]" aria-hidden />
          </span>
          <span>
            <span className="block text-sm font-semibold">Start with something more interesting than 'hey'.</span>
            <span className="mt-0.5 block text-xs text-muted-foreground">
              Your conversation with {partner.name} lives here.
            </span>
          </span>
        </span>
      )}
      {duo.starter && (
        <span className="mt-3 flex items-center gap-2 rounded-xl bg-accent px-3 py-2 text-[0.85rem] text-plum">
          <Sparkles className="h-3.5 w-3.5 shrink-0 text-gold" aria-hidden />
          <span className="min-w-0 flex-1 truncate">{duo.starter.context}</span>
        </span>
      )}
      <span className="mt-3 flex items-center justify-end gap-1 text-xs font-semibold text-primary-ink">
        Open conversation <ArrowRight className="h-3.5 w-3.5" aria-hidden />
      </span>
    </button>
  );
}
