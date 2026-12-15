import { Music, Pause, Play, Search, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { InlineError } from "@/components/ui/Feedback";
import { campusService, type CampusSong } from "@/services";
import { api, isApiError } from "@/services/api";
import type { components } from "@/services/api/schema.gen";

type BrowseResponse = components["schemas"]["CampusMusicBrowseOut"];
type PickerSong = Extract<CampusSong, { source: "itunes" }>;

function toPickerSong(song: CampusSong): PickerSong | null {
  return song.source === "itunes" ? song : null;
}

function browseSections(response: BrowseResponse) {
  return response.sections.map((section) => ({
    id: section.id,
    title: section.title,
    tracks: section.tracks.flatMap((song) => {
      const pickerSong = toPickerSong({
        source: song.source,
        id: song.id,
        title: song.title,
        artist: song.artist,
        artworkUrl: song.artworkUrl,
        link: song.link,
        previewUrl: song.previewUrl ?? null,
      });
      return pickerSong ? [pickerSong] : [];
    }),
  }));
}

function songKey(song: PickerSong) {
  return `${song.source}:${song.id}`;
}

export function CampusSongPicker({
  chosen,
  onChoose,
}: {
  chosen: CampusSong | null;
  onChoose: (song: CampusSong | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [songs, setSongs] = useState<PickerSong[] | null>(null);
  const [browse, setBrowse] = useState<ReturnType<typeof browseSections>>([]);
  const [browseLoading, setBrowseLoading] = useState(false);
  const [browseError, setBrowseError] = useState(false);
  const [browseRetry, setBrowseRetry] = useState(0);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<"none" | "failed" | "rate-limited">("none");
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [previewSeconds, setPreviewSeconds] = useState(0);
  const [unavailable, setUnavailable] = useState<Set<string>>(() => new Set());
  const [tapToPlayKey, setTapToPlayKey] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const activePreviewTarget = useRef<HTMLElement | null>(null);
  const timer = useRef<number | null>(null);
  const progressTimer = useRef<number | null>(null);
  const generation = useRef(0);
  const activeSong = useRef<PickerSong | null>(null);
  const previousChosenKey = useRef(chosen?.source === "itunes" ? songKey(chosen) : null);
  const playbackAction = useRef(0);
  const playedSeconds = useRef(0);
  const segmentStartedAt = useRef<number | null>(null);
  const pausedRef = useRef(false);

  const clearTimers = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    if (progressTimer.current !== null) window.clearInterval(progressTimer.current);
    timer.current = null;
    progressTimer.current = null;
  }, []);

  const stopPreview = useCallback((clearSource = true) => {
    playbackAction.current += 1;
    generation.current += 1;
    clearTimers();
    segmentStartedAt.current = null;
    playedSeconds.current = 0;
    audioRef.current?.pause();
    if (audioRef.current) {
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
    }
    if (audioRef.current && clearSource) {
      audioRef.current.removeAttribute("src");
      audioRef.current.load();
    }
    activeSong.current = null;
    setActiveKey(null);
    setPaused(false);
    pausedRef.current = false;
    setPreviewSeconds(0);
    setTapToPlayKey(null);
  }, [clearTimers]);

  const beginPlaybackClock = useCallback(() => {
    if (segmentStartedAt.current !== null) return;
    const began = Date.now();
    segmentStartedAt.current = began;
    const remaining = Math.max(0, 30 - playedSeconds.current);
    timer.current = window.setTimeout(stopPreview, remaining * 1000);
    progressTimer.current = window.setInterval(() => {
      setPreviewSeconds(Math.min(30, playedSeconds.current + (Date.now() - began) / 1000));
    }, 200);
  }, [stopPreview]);

  const pausePlaybackClock = useCallback(() => {
    if (segmentStartedAt.current !== null) {
      playedSeconds.current = Math.min(
        30,
        playedSeconds.current + (Date.now() - segmentStartedAt.current) / 1000,
      );
      segmentStartedAt.current = null;
      setPreviewSeconds(playedSeconds.current);
    }
    clearTimers();
  }, [clearTimers]);

  const startPreview = useCallback(async (song: PickerSong) => {
    const key = songKey(song);
    if (activeSong.current && songKey(activeSong.current) === key && !pausedRef.current) return;
    if (activeSong.current) stopPreview(false);
    else clearTimers();
    const currentGeneration = generation.current;
    const action = ++playbackAction.current;
    setUnavailable((current) => {
      const next = new Set(current);
      next.delete(key);
      return next;
    });
    setTapToPlayKey(null);
    activeSong.current = song;
    playedSeconds.current = 0;
    segmentStartedAt.current = null;
    setActiveKey(key);
    setPaused(false);
    pausedRef.current = false;
    setPreviewSeconds(0);

    const audio = audioRef.current;
    if (!song.previewUrl || !audio) {
      setUnavailable((current) => new Set(current).add(key));
      stopPreview();
      return;
    }
    audio.src = song.previewUrl;
    audio.onended = () => stopPreview();
    audio.onerror = () => {
      setUnavailable((current) => new Set(current).add(key));
      stopPreview();
    };
    try {
      await audio.play();
      if (currentGeneration !== generation.current || action !== playbackAction.current) return;
      beginPlaybackClock();
    } catch {
      if (currentGeneration === generation.current && action === playbackAction.current) {
        setPaused(true);
        pausedRef.current = true;
        setTapToPlayKey(key);
      }
    }
  }, [beginPlaybackClock, clearTimers, stopPreview]);

  const pausePreview = useCallback(() => {
    playbackAction.current += 1;
    pausePlaybackClock();
    audioRef.current?.pause();
    setPaused(true);
    pausedRef.current = true;
  }, [pausePlaybackClock]);

  const resumePreview = useCallback(async () => {
    const song = activeSong.current;
    if (!song) return;
    const key = songKey(song);
    const currentGeneration = generation.current;
    const action = ++playbackAction.current;
    setTapToPlayKey(null);
    try {
      await audioRef.current?.play();
      if (currentGeneration !== generation.current || action !== playbackAction.current) return;
      setPaused(false);
      pausedRef.current = false;
      beginPlaybackClock();
    } catch {
      if (currentGeneration !== generation.current || action !== playbackAction.current) return;
      setTapToPlayKey(key);
      setPaused(true);
      pausedRef.current = true;
    }
  }, [beginPlaybackClock]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    if (!query.trim()) {
      setSongs(null);
      setSearching(false);
      setError("none");
      setBrowseLoading(true);
      setBrowseError(false);
      api
        .get<BrowseResponse>("/v1/campus/music/browse", { signal: controller.signal })
        .then((response) => {
          if (!controller.signal.aborted) setBrowse(browseSections(response));
        })
        .catch(() => {
          if (!controller.signal.aborted) setBrowseError(true);
        })
        .finally(() => {
          if (!controller.signal.aborted) setBrowseLoading(false);
        });
      return () => controller.abort();
    }
    setBrowseLoading(false);
    setSongs(null);
    setError("none");
    const timeout = window.setTimeout(() => {
      setSearching(true);
      setError("none");
      campusService
        .searchSongs(query, controller.signal)
        .then((results) => setSongs(results.flatMap((song) => {
          const pickerSong = toPickerSong(song);
          return pickerSong ? [pickerSong] : [];
        })))
        .catch((caught: unknown) => {
          if (controller.signal.aborted) return;
          setError(isApiError(caught) && caught.status === 429 ? "rate-limited" : "failed");
        })
        .finally(() => {
          if (!controller.signal.aborted) setSearching(false);
        });
    }, 400);
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [browseRetry, open, query]);

  useEffect(() => () => stopPreview(), [stopPreview]);

  useEffect(() => {
    const nextChosenKey = chosen?.source === "itunes" ? songKey(chosen) : null;
    if (previousChosenKey.current && !nextChosenKey) stopPreview();
    previousChosenKey.current = nextChosenKey;
  }, [chosen, stopPreview]);

  useEffect(() => {
    const target = activePreviewTarget.current;
    if (!open || !activeKey || !target || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry && !entry.isIntersecting) stopPreview();
      },
      { threshold: 0.15 },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [activeKey, open, stopPreview]);

  const closePicker = () => {
    stopPreview();
    setOpen(false);
  };

  const select = (song: PickerSong) => {
    if (!(activeKey === songKey(song) && !paused)) {
      if (activeKey === songKey(song) && tapToPlayKey === songKey(song)) void resumePreview();
      else void startPreview(song);
    }
    onChoose(song);
    setOpen(false);
  };

  const togglePreview = (song: PickerSong) => {
    if (activeKey === songKey(song)) {
      if (paused) void resumePreview();
      else pausePreview();
    } else void startPreview(song);
  };

  const errorState =
    error === "rate-limited" ? (
      <InlineError title="Too many music requests." detail="Wait a minute, then try again." className="mt-3" />
    ) : error === "failed" ? (
      <InlineError title="Music search is unavailable." detail="Try again in a moment." className="mt-3" />
    ) : null;

  const renderSong = (song: PickerSong) => {
    const key = songKey(song);
    const isActive = activeKey === key;
    const isPlaying = isActive && !paused;
    const unavailableForSong = unavailable.has(key);
    return (
      <li key={key} className="flex min-h-14 items-center gap-2 rounded-2xl px-2.5 py-2 hover:bg-muted">
        <button
          type="button"
          ref={(node) => {
            if (isActive) activePreviewTarget.current = node;
          }}
          onClick={() => togglePreview(song)}
          aria-label={unavailableForSong ? `Preview not available for ${song.title}` : tapToPlayKey === key ? `Tap to play ${song.title}` : isPlaying ? `Pause ${song.title} preview` : `Play ${song.title} preview`}
          className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-foreground text-background tap"
        >
          {song.artworkUrl ? <img src={song.artworkUrl} alt="" className="h-full w-full object-cover" /> : <Music className="h-4 w-4" aria-hidden />}
          <span className="absolute inset-0 flex items-center justify-center bg-black/45">
            {isPlaying ? <Pause className="h-4 w-4" aria-hidden /> : <Play className="h-4 w-4" aria-hidden />}
          </span>
          {isActive && (
            <svg className="pointer-events-none absolute inset-0 h-full w-full -rotate-90" viewBox="0 0 40 40" aria-hidden>
              <circle cx="20" cy="20" r="18" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray={`${(previewSeconds / 30) * 113} 113`} />
            </svg>
          )}
        </button>
        <button
          type="button"
          onClick={() => select(song)}
          aria-label={`Select ${song.title}`}
          className="min-w-0 flex-1 text-left tap"
        >
          <span className="block truncate text-sm font-semibold">{song.title}</span>
          <span className="block truncate text-xs text-muted-foreground">{song.artist}</span>
          {unavailableForSong && <span className="block text-[0.68rem] text-muted-foreground">Preview not available</span>}
          {tapToPlayKey === key && chosen?.source === song.source && chosen.id === song.id && (
            <span className="block text-[0.68rem] text-muted-foreground">Tap to play</span>
          )}
        </button>
        {chosen?.source === song.source && chosen.id === song.id && (
          <span className="rounded-full bg-primary px-3 py-1 text-xs font-semibold text-ink">Selected</span>
        )}
      </li>
    );
  };

  const chosenIsItunes = chosen?.source === "itunes";
  const chosenKey = chosenIsItunes ? songKey(chosen) : null;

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
            {chosenIsItunes && (
              <button
                type="button"
                onClick={() => {
                  if (activeKey === chosenKey) {
                    if (paused) void resumePreview();
                    else pausePreview();
                  } else void startPreview(chosen);
                }}
                aria-label={tapToPlayKey === chosenKey ? `Tap to play selected song: ${chosen.title}` : activeKey === chosenKey && !paused ? `Pause selected song: ${chosen.title}` : `Play selected song: ${chosen.title}`}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-foreground text-background tap"
              >
                {activeKey === chosenKey && !paused ? <Pause className="h-3.5 w-3.5" aria-hidden /> : <Play className="h-3.5 w-3.5" aria-hidden />}
              </button>
            )}
            <button type="button" onClick={() => setOpen(true)} className="min-w-0 text-left tap" aria-label="Change selected song">
              <span className="block max-w-36 truncate font-semibold">{chosen.title}</span>
              <span className="block max-w-24 truncate text-muted-foreground">{chosen.artist}</span>
              {tapToPlayKey === chosenKey && <span className="block text-[0.65rem] text-muted-foreground">Tap to play</span>}
            </button>
            <button
              type="button"
              onClick={() => {
                stopPreview();
                onChoose(null);
              }}
              aria-label="Remove selected song"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted-foreground tap"
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          </span>
        )}
      </div>

      <audio ref={audioRef} className="sr-only" preload="none" aria-hidden="true" />

      <BottomSheet open={open} onClose={closePicker} title="Add music">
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

        {errorState}
        {!query.trim() && browseLoading && (
          <div className="mt-4 space-y-5" aria-label="Loading music sections" role="status">
            {Array.from({ length: 3 }, (_, index) => (
              <div key={index}>
                <div className="mb-3 h-5 w-40 animate-pulse rounded bg-muted" />
                <div className="space-y-2">
                  {Array.from({ length: 2 }, (_, row) => (
                    <div key={row} className="flex items-center gap-3 rounded-2xl bg-muted/70 p-2">
                      <div className="h-10 w-10 animate-pulse rounded-xl bg-muted" />
                      <div className="flex-1 space-y-2">
                        <div className="h-3 w-2/3 animate-pulse rounded bg-muted" />
                        <div className="h-2.5 w-1/3 animate-pulse rounded bg-muted" />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
            <span className="sr-only">Loading music browse sections</span>
          </div>
        )}
        {!query.trim() && !browseLoading && browseError && (
          <div className="py-8 text-center">
            <p className="text-sm text-muted-foreground">Music browse is unavailable.</p>
            <button
              type="button"
              onClick={() => setBrowseRetry((attempt) => attempt + 1)}
              className="mt-3 min-h-10 rounded-full bg-primary px-4 text-sm font-semibold text-ink tap"
            >
              Retry
            </button>
          </div>
        )}
        {!query.trim() && !browseLoading && !browseError && browse.length === 0 && (
          <p className="py-8 text-center text-sm text-muted-foreground">No music sections are available.</p>
        )}
        {!query.trim() && !browseLoading && !browseError && browse.length > 0 && (
          <div className="mt-4 space-y-6">
            {browse.map((section) => (
              <section key={section.id} aria-labelledby={`music-section-${section.id}`}>
                <h3 id={`music-section-${section.id}`} className="mb-2 font-title text-lg">{section.title}</h3>
                {section.tracks.length > 0 ? (
                  <ul className="space-y-1.5">{section.tracks.map(renderSong)}</ul>
                ) : (
                  <p className="text-sm text-muted-foreground">No songs in this section yet.</p>
                )}
              </section>
            ))}
          </div>
        )}
        {searching && <p className="py-5 text-center text-sm text-muted-foreground">Searching…</p>}
        {!searching && error === "none" && songs?.length === 0 && <p className="py-5 text-center text-sm text-muted-foreground">No songs found.</p>}
        {!searching && error === "none" && !query.trim() && (
          <p className="py-5 text-center text-sm text-muted-foreground">Search for a song or artist.</p>
        )}
        {!searching && error === "none" && songs && songs.length > 0 && (
          <ul className="mt-3 space-y-1.5">{songs.map(renderSong)}</ul>
        )}
      </BottomSheet>
    </>
  );
}
