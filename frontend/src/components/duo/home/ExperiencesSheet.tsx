import { ChevronRight, Send } from "lucide-react";
import { ACTIVITIES } from "@/config/activities";
import { ROOM_ORDER, ROOMS } from "@/config/rooms";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { cn } from "@/lib/utils";
import type { ActivityKind, DuoRoomId } from "@/types";
import { ACTIVITY_ICONS, ROOM_ICONS, ROOM_TONES } from "../icons";

/** What "Start an experience" can invite the partner to. */
const INVITABLE: readonly { room: DuoRoomId; activity: ActivityKind | null; label: string }[] = [
  { room: "games", activity: "this_or_that", label: "This or That" },
  { room: "music", activity: null, label: "Music Room" },
  { room: "movie", activity: null, label: "Movie Room" },
  { room: "hangout", activity: "first_hangout", label: "Build a hangout" },
  { room: "questions", activity: "our_questions", label: "Questions" },
  { room: "campus", activity: "campus_bingo", label: "Campus Bingo" },
];

interface ExperiencesSheetProps {
  mode: "browse" | "invite" | null;
  partnerName: string;
  onClose: () => void;
  onOpen: (room: DuoRoomId, activity: ActivityKind | null) => void;
  onInvite: (room: DuoRoomId, activity: ActivityKind | null) => void;
}

/**
 * "See all experiences" (every room and what's in it) or "Start an experience"
 * (invite the partner to one).
 */
export function ExperiencesSheet({ mode, partnerName, onClose, onOpen, onInvite }: ExperiencesSheetProps) {
  return (
    <BottomSheet
      open={mode !== null}
      onClose={onClose}
      title={mode === "invite" ? "Start an experience" : "All experiences"}
    >
      {mode === "invite" ? (
        <>
          <p className="-mt-1 mb-4 text-sm text-muted-foreground">
            {partnerName} gets an invitation. You'll see when they join.
          </p>
          <ul className="overflow-hidden rounded-2xl bg-card ring-1 ring-border">
            {INVITABLE.map((item) => {
              const Icon = item.activity ? ACTIVITY_ICONS[item.activity] : ROOM_ICONS[item.room];
              return (
                <li key={item.label} className="border-t border-border first:border-t-0">
                  <button
                    type="button"
                    onClick={() => onInvite(item.room, item.activity)}
                    className="flex min-h-14 w-full items-center gap-3 px-4 text-left transition hover:bg-muted/50"
                  >
                    <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-xl", ROOM_TONES[item.room].chip)}>
                      <Icon className="h-4 w-4" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold">{item.label}</span>
                      <span className="block truncate text-xs text-muted-foreground">{ROOMS[item.room].headline}</span>
                    </span>
                    <Send className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <div className="space-y-3">
          {ROOM_ORDER.map((room) => {
            const info = ROOMS[room];
            const RoomIcon = ROOM_ICONS[room];
            return (
              <section key={room} className="overflow-hidden rounded-2xl bg-card ring-1 ring-border">
                <button
                  type="button"
                  onClick={() => onOpen(room, null)}
                  className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-muted/50"
                >
                  <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl", ROOM_TONES[room].chip)}>
                    <RoomIcon className="h-[1.1rem] w-[1.1rem]" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[0.75rem] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                      {info.category}
                    </span>
                    <span className="block text-sm font-semibold">{info.title}</span>
                    <span className="block text-xs text-muted-foreground">{info.description}</span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                </button>
                {info.activities.length > 1 && (
                  <ul className="border-t border-border px-2 py-1.5">
                    {info.activities.map((kind) => {
                      const Icon = ACTIVITY_ICONS[kind];
                      return (
                        <li key={kind}>
                          <button
                            type="button"
                            onClick={() => onOpen(room, kind)}
                            className="flex min-h-11 w-full items-center gap-2.5 rounded-xl px-2 text-left text-[0.85rem] transition hover:bg-muted/50"
                          >
                            <Icon className="h-4 w-4 text-muted-foreground" aria-hidden />
                            <span className="flex-1">{ACTIVITIES[kind].title}</span>
                            <span className="text-[0.77rem] text-muted-foreground">{ACTIVITIES[kind].length}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}
    </BottomSheet>
  );
}
