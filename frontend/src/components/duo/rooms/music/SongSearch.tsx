import { Check, Plus, Search } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { formatDuration } from "@/lib/media";
import { describeError } from "@/services/api";
import { browseSongs, type FoundSong, searchSongs } from "@/services/music/SongSearch";
import type { DuoId } from "@/types";

/**
 * Browse and search the Duo's iTunes music catalogue.
 */
export function SongSearch({ duoId, queued, onAdd }: { duoId: DuoId; queued: ReadonlySet<string>; onAdd: (trackId: string) => void }) {
  const [query, setQuery] = useState("");
  const [songs, setSongs] = useState<FoundSong[] | null>(null);
  const [sections, setSections] = useState<Awaited<ReturnType<typeof browseSongs>>>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    void browseSongs(duoId).then((data) => { if (alive) setSections(data); }).catch((error) => { if (alive) setProblem(describeError(error)); });
    return () => {
      alive = false;
    };
  }, [duoId]);

  const search = async (event: FormEvent) => {
    event.preventDefault();
    const words = query.trim();
    if (!words || busy) return;
    setBusy(true);
    setProblem(null);
    try {
      setSongs(await searchSongs(duoId, words));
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
          placeholder="Search songs"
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
            <li key={song.id}>
              <button
                type="button"
                disabled={queued.has(`itunes:${song.id}`)}
                onClick={() => onAdd(`itunes:${song.id}`)}
                className="flex min-h-14 w-full items-center gap-3 rounded-2xl px-2 text-left transition hover:bg-muted/60 disabled:opacity-45"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{song.title}</span>
                  <span className="block truncate text-xs text-muted-foreground">{song.artist}</span>
                </span>
                <span className="shrink-0 text-[0.77rem] tabular-nums text-muted-foreground">{formatDuration(song.durationMs)}</span>
                {queued.has(`itunes:${song.id}`) ? (
                  <Check className="h-4 w-4 shrink-0 text-muted-foreground" aria-label="Already in the queue" />
                ) : (
                  <Plus className="h-4 w-4 shrink-0 text-primary-ink" aria-hidden />
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
      {!songs && sections.map((section) => (
        <section key={section.id} className="mt-4" aria-label={section.title}>
          <h3 className="mb-2 px-2 text-sm font-semibold">{section.title}</h3>
          <ul className="space-y-1">
            {section.tracks.map((song) => (
              <li key={song.id}>
                <button type="button" disabled={queued.has(`itunes:${song.id}`)} onClick={() => onAdd(`itunes:${song.id}`)} className="flex min-h-14 w-full items-center gap-3 rounded-2xl px-2 text-left transition hover:bg-muted/60 disabled:opacity-45">
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{song.title}</span><span className="block truncate text-xs text-muted-foreground">{song.artist}</span></span>
                  <span className="shrink-0 text-[0.77rem] tabular-nums text-muted-foreground">{formatDuration(song.durationMs)}</span>
                  <Plus className="h-4 w-4 shrink-0 text-primary-ink" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <p className="mt-3 text-[0.75rem] text-muted-foreground">Choose a song to add it to your queue.</p>
    </section>
  );
}
