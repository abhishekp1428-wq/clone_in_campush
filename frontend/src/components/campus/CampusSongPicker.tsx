import { Music, Search, X } from "lucide-react";
import { useEffect, useState } from "react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { InlineError } from "@/components/ui/Feedback";
import { campusService, type CampusSong } from "@/services";

export function CampusSongPicker({
  chosen,
  onChoose,
}: {
  chosen: CampusSong | null;
  onChoose: (song: CampusSong | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [songs, setSongs] = useState<CampusSong[] | null>(null);
  const [problem, setProblem] = useState(false);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      campusService
        .searchSongs(query, controller.signal)
        .then((result) => {
          setSongs(result);
          setProblem(false);
        })
        .catch(() => {
          if (!controller.signal.aborted) setProblem(true);
        });
    }, 120);
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [open, query]);

  return (
    <>
      <div className="flex min-h-11 min-w-0 flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex min-h-11 min-w-0 items-center gap-2 rounded-full bg-primary px-4 text-sm font-semibold text-ink tap"
        >
          <Music className="h-4 w-4 shrink-0" aria-hidden />
          <span>{chosen ? "Change music" : "Music"}</span>
        </button>
        {chosen && (
          <span className="flex min-h-10 min-w-0 items-center gap-2 rounded-full bg-card px-3 text-xs ring-1 ring-border">
            <span className="min-w-0 truncate font-semibold">{chosen.title}</span>
            <span className="max-w-24 truncate text-muted-foreground">{chosen.artist}</span>
            <button
              type="button"
              onClick={() => onChoose(null)}
              aria-label="Remove selected song"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted-foreground tap"
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          </span>
        )}
      </div>

      <BottomSheet open={open} onClose={() => setOpen(false)} title="Add music">
        <label className="flex min-h-12 items-center gap-2 rounded-2xl bg-muted px-3.5">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search songs or artists"
            aria-label="Search songs or artists"
            className="min-w-0 flex-1 bg-transparent text-base outline-hidden placeholder:text-muted-foreground"
          />
        </label>
        {problem ? (
          <InlineError title="Couldn't load songs." detail="Check your connection and try again." className="mt-3" />
        ) : (
          <ul className="mt-3 space-y-1.5">
            {(songs ?? []).map((song) => (
              <li key={`${song.source}:${song.id}`}>
                <button
                  type="button"
                  onClick={() => {
                    onChoose(song);
                    setOpen(false);
                  }}
                  className="flex min-h-14 w-full items-center gap-3 rounded-2xl px-2.5 py-2 text-left hover:bg-muted tap"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-foreground text-background">
                    {song.artworkUrl ? (
                      <img src={song.artworkUrl} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <Music className="h-4 w-4" aria-hidden />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{song.title}</span>
                    <span className="block truncate text-xs text-muted-foreground">{song.artist}</span>
                  </span>
                  {chosen?.source === song.source && chosen.id === song.id && (
                    <span className="rounded-full bg-primary px-3 py-1 text-xs font-semibold text-ink">Selected</span>
                  )}
                </button>
              </li>
            ))}
            {songs?.length === 0 && (
              <li className="py-6 text-center text-sm text-muted-foreground">No songs found.</li>
            )}
          </ul>
        )}
      </BottomSheet>
    </>
  );
}
