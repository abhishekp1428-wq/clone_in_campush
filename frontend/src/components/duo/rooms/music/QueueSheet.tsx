import { Check, ListMusic, Plus } from "lucide-react";
import { useState } from "react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { formatDuration, trackOf } from "@/lib/media";
import { cn } from "@/lib/utils";
import { musicService } from "@/services";
import type { DuoId, DuoParticipant, QueueItem } from "@/types";
import { Portrait } from "../../activities/ActivityShell";
import { SongSearch } from "./SongSearch";
import { TrackCover } from "./TrackArt";

/** The Duo's queue, and the catalogue (and, where it's allowed, song search) to add from. Who added what stays visible. */
export function QueueSheet({
  open,
  duoId,
  queue,
  currentItemId,
  partner,
  me,
  onClose,
  onPlay,
  onAdd,
}: {
  open: boolean;
  duoId: DuoId;
  queue: readonly QueueItem[];
  currentItemId: string | null;
  partner: DuoParticipant;
  me: DuoParticipant;
  onClose: () => void;
  onPlay: (itemId: string) => void;
  onAdd: (trackId: string) => void;
}) {
  const [adding, setAdding] = useState(false);
  const queued = new Set(queue.map((item) => item.trackId));
  const catalog = musicService.catalog();

  return (
    <BottomSheet
      open={open}
      onClose={() => {
        setAdding(false);
        onClose();
      }}
      title={adding ? "Add a song" : "Your queue"}
    >
      {adding ? (
        <>
          <SongSearch
            duoId={duoId}
            queued={queued}
            onAdd={(trackId) => {
              onAdd(trackId);
              setAdding(false);
            }}
          />
          <ul className="space-y-1.5">
          {catalog.map((track) => (
            <li key={track.id}>
              <button
                type="button"
                disabled={queued.has(track.id)}
                onClick={() => {
                  onAdd(track.id);
                  setAdding(false);
                }}
                className="flex min-h-16 w-full items-center gap-3 rounded-2xl px-2 text-left transition hover:bg-muted/60 disabled:opacity-45"
              >
                <span className="h-11 w-11 shrink-0 overflow-hidden rounded-xl">
                  <TrackCover track={track} rounded="rounded-xl" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{track.title}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {track.artist}{track.kind !== "itunes" && track.mood ? ` · ${track.mood}` : ""}
                  </span>
                </span>
                {queued.has(track.id) ? (
                  <Check className="h-4 w-4 shrink-0 text-muted-foreground" aria-label="Already in the queue" />
                ) : (
                  <Plus className="h-4 w-4 shrink-0 text-primary-ink" aria-hidden />
                )}
              </button>
            </li>
          ))}
          </ul>
        </>
      ) : (
        <>
          <ol className="space-y-1.5">
            {queue.map((item, i) => {
              const track = trackOf(item);
              if (!track) return null;
              const playing = item.id === currentItemId;
              const person = item.addedBy === "me" ? me : item.addedBy === "them" ? partner : null;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => onPlay(item.id)}
                    className={cn(
                      "flex min-h-16 w-full items-center gap-3 rounded-2xl px-2 text-left transition hover:bg-muted/60",
                      playing && "bg-primary/8",
                    )}
                  >
                    <span className="w-4 shrink-0 text-center text-xs tabular-nums text-muted-foreground">
                      {playing ? <ListMusic className="h-3.5 w-3.5 text-primary-ink" aria-label="Playing" /> : i + 1}
                    </span>
                    <span className="h-11 w-11 shrink-0 overflow-hidden rounded-xl">
                      <TrackCover track={track} rounded="rounded-xl" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={cn("block truncate text-sm", playing ? "font-semibold text-primary-ink" : "font-medium")}>
                        {track.title}
                      </span>
                      <span className="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
                        {person ? (
                          <>
                            <Portrait src={person.photo} label={person.name} size={16} className="ring-0" />
                            added by {item.addedBy === "me" ? "you" : person.name}
                          </>
                        ) : (
                          "a song to start you off"
                        )}
                      </span>
                    </span>
                    <span className="shrink-0 text-[0.77rem] tabular-nums text-muted-foreground">
                      {formatDuration(track.durationMs)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-primary text-sm font-semibold text-ink tap"
          >
            <Plus className="h-4 w-4" aria-hidden /> Add a song
          </button>
        </>
      )}
    </BottomSheet>
  );
}
