import { Check, Plus, Search } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { formatDuration } from "@/lib/media";
import { describeError } from "@/services/api";
import { type FoundSong, searchSongs, songSearchAvailable } from "@/services/music/SongSearch";

/**
 * Epidemic Sound search, above the catalogue, wherever the server allows it (a
 * local prototype; never the live site until there's a licence). Elsewhere it
 * isn't there at all.
 */
export function SongSearch({ queued, onAdd }: { queued: ReadonlySet<string>; onAdd: (trackId: string) => void }) {
  const [available, setAvailable] = useState(false);
  const [query, setQuery] = useState("");
  const [songs, setSongs] = useState<FoundSong[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    void songSearchAvailable().then((yes) => {
      if (alive) setAvailable(yes);
    });
    return () => {
      alive = false;
    };
  }, []);

  if (!available) return null;

  const search = async (event: FormEvent) => {
    event.preventDefault();
    const words = query.trim();
    if (!words || busy) return;
    setBusy(true);
    setProblem(null);
    try {
      setSongs(await searchSongs(words));
    } catch (error) {
      setProblem(describeError(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-label="Search for a song" className="mb-4">
      <form onSubmit={search} className="flex gap-2">
        <label htmlFor="song-search" className="sr-only">
          Search songs
        </label>
        <input
          id="song-search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          maxLength={120}
          placeholder="Search Epidemic Sound"
          className="min-h-12 min-w-0 flex-1 rounded-full bg-card px-4 text-sm ring-1 ring-inset ring-border"
        />
        <button type="submit" disabled={busy || !query.trim()} aria-label="Search" className="grid h-12 w-12 place-items-center rounded-full bg-primary text-ink tap disabled:opacity-45">
          <Search className="h-4 w-4" aria-hidden />
        </button>
      </form>
      {problem && (
        <p role="alert" className="mt-2 text-center text-sm">
          {problem}
        </p>
      )}
      {songs && songs.length === 0 && <p className="mt-3 text-center text-sm text-muted-foreground">No songs found.</p>}
      {songs && songs.length > 0 && (
        <ul className="mt-2 space-y-1">
          {songs.map((song) => (
            <li key={song.trackId}>
              <button
                type="button"
                disabled={queued.has(song.trackId)}
                onClick={() => onAdd(song.trackId)}
                className="flex min-h-14 w-full items-center gap-3 rounded-2xl px-2 text-left transition hover:bg-muted/60 disabled:opacity-45"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{song.title}</span>
                  <span className="block truncate text-xs text-muted-foreground">{song.artist}</span>
                </span>
                <span className="shrink-0 text-[0.77rem] tabular-nums text-muted-foreground">{formatDuration(song.durationMs)}</span>
                {queued.has(song.trackId) ? (
                  <Check className="h-4 w-4 shrink-0 text-muted-foreground" aria-label="Already in the queue" />
                ) : (
                  <Plus className="h-4 w-4 shrink-0 text-primary-ink" aria-hidden />
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-[0.75rem] text-muted-foreground">Previews from Epidemic Sound. Or pick one of ours:</p>
    </section>
  );
}
