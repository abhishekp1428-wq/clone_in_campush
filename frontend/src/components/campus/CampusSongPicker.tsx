import { Music, Pause, Play, Search, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { InlineError } from "@/components/ui/Feedback";
import { campusService, type CampusSong } from "@/services";
import { api, isApiError } from "@/services/api";
import type { components } from "@/services/api/schema.gen";

type BrowseResponse = components["schemas"]["CampusMusicBrowseOut"];

function browseSections(response: BrowseResponse) {
  return response.sections.map((section) => ({
    id: section.id,
    title: section.title,
    tracks: section.tracks.map((song) => ({
      source: song.source,
      id: song.id,
      title: song.title,
      artist: song.artist,
      artworkUrl: song.artworkUrl,
      link: song.link,
      startSec: song.startSec,
      previewUrl: song.previewUrl ?? null,
    } satisfies CampusSong)),
  }));
}

interface PreviewYoutubePlayer {
  destroy(): void;
  playVideo(): void;
  pauseVideo(): void;
  getPlayerState(): number;
}

interface PreviewYoutubeApi {
  Player: new (
    target: HTMLElement,
    options: {
      videoId: string;
      playerVars: Record<string, number>;
      events: {
        onReady: (event: { target: PreviewYoutubePlayer }) => void;
        onStateChange: (event: { data: number }) => void;
        onError: () => void;
      };
    },
  ) => PreviewYoutubePlayer;
  PlayerState: { PLAYING: number };
}

let youtubeApi: Promise<PreviewYoutubeApi> | null = null;

function loadYoutubeApi(): Promise<PreviewYoutubeApi> {
  const current = window.YT as unknown as PreviewYoutubeApi | undefined;
  if (current?.Player) return Promise.resolve(current);
  if (youtubeApi) return youtubeApi;
  youtubeApi = new Promise((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previous?.();
      const loaded = window.YT as unknown as PreviewYoutubeApi | undefined;
      if (loaded) resolve(loaded);
      else reject(new Error("YouTube player did not load."));
    };
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.async = true;
    script.onerror = () => {
      youtubeApi = null;
      reject(new Error("YouTube player did not load."));
    };
    document.head.appendChild(script);
  });
  return youtubeApi;
}

function songKey(song: CampusSong) {
  return `${song.source}:${song.id}`;
}

function seconds(value: string): number {
  const match = /^(\d{1,3}):([0-5]\d)$/.exec(value.trim());
  return match ? Math.min(3600, Number(match[1]) * 60 + Number(match[2])) : 0;
}

function timeLabel(value: number): string {
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, "0")}`;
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
  const [youtubeLink, setYoutubeLink] = useState("");
  const [youtubeCandidate, setYoutubeCandidate] = useState<CampusSong | null>(null);
  const [startTime, setStartTime] = useState("0:00");
  const [songs, setSongs] = useState<CampusSong[] | null>(null);
  const [browse, setBrowse] = useState<ReturnType<typeof browseSections>>([]);
  const [browseLoading, setBrowseLoading] = useState(false);
  const [browseError, setBrowseError] = useState(false);
  const [browseRetry, setBrowseRetry] = useState(0);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<"none" | "failed" | "rate-limited">("none");
  const [resolvingLink, setResolvingLink] = useState(false);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [previewSeconds, setPreviewSeconds] = useState(0);
  const [unavailable, setUnavailable] = useState<Set<string>>(() => new Set());
  const audioRef = useRef<HTMLAudioElement>(null);
  const youtubeHost = useRef<HTMLDivElement>(null);
  const activePreviewTarget = useRef<HTMLElement | null>(null);
  const youtubePlayer = useRef<PreviewYoutubePlayer | null>(null);
  const timer = useRef<number | null>(null);
  const progressTimer = useRef<number | null>(null);
  const generation = useRef(0);
  const activeSong = useRef<CampusSong | null>(null);
  const activeStart = useRef(0);

  const clearTimers = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    if (progressTimer.current !== null) window.clearInterval(progressTimer.current);
    timer.current = null;
    progressTimer.current = null;
  }, []);

  const stopPreview = useCallback(() => {
    generation.current += 1;
    clearTimers();
    audioRef.current?.pause();
    if (audioRef.current) {
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current.removeAttribute("src");
      audioRef.current.load();
    }
    youtubePlayer.current?.pauseVideo();
    youtubePlayer.current?.destroy();
    youtubePlayer.current = null;
    activeSong.current = null;
    setActiveKey(null);
    setPreviewSeconds(0);
  }, [clearTimers]);

  const markUnavailable = useCallback((key: string) => {
    setUnavailable((current) => new Set(current).add(key));
    stopPreview();
  }, [stopPreview]);

  const startPreview = useCallback(async (song: CampusSong, startAt = song.startSec) => {
    stopPreview();
    const currentGeneration = generation.current;
    const key = songKey(song);
    setUnavailable((current) => {
      const next = new Set(current);
      next.delete(key);
      return next;
    });
    activeSong.current = song;
    activeStart.current = startAt;
    setActiveKey(key);
    setPreviewSeconds(0);

    if (song.source === "itunes") {
      const audio = audioRef.current;
      if (!song.previewUrl || !audio) {
        markUnavailable(key);
        return;
      }
      audio.src = song.previewUrl;
      audio.onended = stopPreview;
      audio.onerror = () => markUnavailable(key);
      try {
        await audio.play();
        if (currentGeneration !== generation.current) return;
        timer.current = window.setTimeout(stopPreview, 30_000);
        const began = Date.now();
        progressTimer.current = window.setInterval(
          () => setPreviewSeconds(Math.min(30, (Date.now() - began) / 1000)),
          200,
        );
      } catch {
        if (currentGeneration === generation.current) markUnavailable(key);
      }
      return;
    }

    try {
      const api = await loadYoutubeApi();
      if (!youtubeHost.current) await new Promise((resolve) => window.setTimeout(resolve, 0));
      if (currentGeneration !== generation.current || !youtubeHost.current) return;
      const player = new api.Player(youtubeHost.current, {
        videoId: song.id,
        playerVars: {
          autoplay: 1,
          controls: 1,
          rel: 0,
          playsinline: 1,
          start: Math.floor(startAt),
          end: Math.floor(startAt) + 30,
        },
        events: {
          onReady: ({ target }) => {
            if (currentGeneration !== generation.current) {
              target.destroy();
              return;
            }
            youtubePlayer.current = target;
            target.playVideo();
            timer.current = window.setTimeout(() => {
              if (target.getPlayerState() !== api.PlayerState.PLAYING) markUnavailable(key);
            }, 1500);
          },
          onStateChange: ({ data }) => {
            if (data !== api.PlayerState.PLAYING || currentGeneration !== generation.current) return;
            if (timer.current !== null) window.clearTimeout(timer.current);
            const began = Date.now();
            timer.current = window.setTimeout(stopPreview, 30_000);
            progressTimer.current = window.setInterval(
              () => setPreviewSeconds(Math.min(30, (Date.now() - began) / 1000)),
              200,
            );
          },
          onError: () => markUnavailable(key),
        },
      });
      youtubePlayer.current = player;
    } catch {
      if (currentGeneration === generation.current) markUnavailable(key);
    }
  }, [markUnavailable, stopPreview]);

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
        .then(setSongs)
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

  useEffect(() => {
    if (!open || chosen?.source !== "youtube") return;
    setStartTime(timeLabel(chosen.startSec));
  }, [open, chosen?.id, chosen?.source, chosen?.startSec]);

  useEffect(() => () => stopPreview(), [stopPreview]);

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

  const resolveYoutube = async () => {
    setResolvingLink(true);
    setError("none");
    try {
      const song = await campusService.resolveSong({ source: "youtube", id: youtubeLink.trim() });
      const withStart = { ...song, startSec: seconds(startTime) };
      setYoutubeCandidate(withStart);
      setYoutubeLink("");
      void startPreview(withStart, withStart.startSec);
    } catch (caught) {
      setError(isApiError(caught) && caught.status === 429 ? "rate-limited" : "failed");
    } finally {
      setResolvingLink(false);
    }
  };

  const select = (song: CampusSong) => {
    stopPreview();
    onChoose({ ...song, startSec: song.source === "youtube" ? seconds(startTime) : 0 });
    setOpen(false);
  };

  const togglePreview = (song: CampusSong) => {
    if (activeKey === songKey(song)) stopPreview();
    else void startPreview(song, song.source === "youtube" ? seconds(startTime) : 0);
  };

  const errorState =
    error === "rate-limited" ? (
      <InlineError title="Too many music requests." detail="Wait a minute, then try again." className="mt-3" />
    ) : error === "failed" ? (
      <InlineError title="Music search is unavailable." detail="Try again in a moment." className="mt-3" />
    ) : null;

  const renderSong = (song: CampusSong) => {
    const key = songKey(song);
    const isActive = activeKey === key;
    const unavailableForSong = unavailable.has(key);
    return (
      <li key={key} className="flex min-h-14 items-center gap-2 rounded-2xl px-2.5 py-2 hover:bg-muted">
        <button
          type="button"
          ref={(node) => {
            if (isActive) activePreviewTarget.current = node;
          }}
          onClick={() => togglePreview(song)}
          aria-label={unavailableForSong ? `Preview not available for ${song.title}` : isActive ? `Pause ${song.title} preview` : `Play ${song.title} preview`}
          className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-foreground text-background tap"
        >
          {song.artworkUrl ? <img src={song.artworkUrl} alt="" className="h-full w-full object-cover" /> : <Music className="h-4 w-4" aria-hidden />}
          <span className="absolute inset-0 flex items-center justify-center bg-black/45">
            {isActive ? <Pause className="h-4 w-4" aria-hidden /> : <Play className="h-4 w-4" aria-hidden />}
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
        </button>
        {chosen?.source === song.source && chosen.id === song.id && (
          <span className="rounded-full bg-primary px-3 py-1 text-xs font-semibold text-ink">Selected</span>
        )}
      </li>
    );
  };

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
            <button
              type="button"
              ref={(node) => {
                if (activeKey === songKey(chosen)) activePreviewTarget.current = node;
              }}
              onClick={() => {
                if (activeKey === songKey(chosen)) {
                  stopPreview();
                } else if (chosen.source === "youtube") {
                  setOpen(true);
                  window.setTimeout(() => void startPreview(chosen, chosen.startSec), 0);
                } else togglePreview(chosen);
              }}
              aria-label={activeKey === songKey(chosen) ? `Pause selected song: ${chosen.title}` : `Play selected song: ${chosen.title}`}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-foreground text-background tap"
            >
              {activeKey === songKey(chosen) ? <Pause className="h-3.5 w-3.5" aria-hidden /> : <Play className="h-3.5 w-3.5" aria-hidden />}
            </button>
            <button type="button" onClick={() => setOpen(true)} className="min-w-0 text-left tap" aria-label="Change selected song">
              <span className="block max-w-36 truncate font-semibold">{chosen.title}</span>
              <span className="block max-w-24 truncate text-muted-foreground">{chosen.artist}</span>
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

        <div className="mt-3 rounded-2xl bg-muted p-3">
          <label className="block text-xs font-semibold text-muted-foreground" htmlFor="youtube-song-link">
            Paste YouTube link
          </label>
          <div className="mt-1.5 flex gap-2">
            <input
              id="youtube-song-link"
              type="url"
              value={youtubeLink}
              onChange={(event) => setYoutubeLink(event.target.value)}
              placeholder="https://youtube.com/watch?v=…"
              className="min-w-0 flex-1 rounded-xl bg-card px-3 py-2 text-base outline-hidden"
            />
            <button
              type="button"
              onClick={() => void resolveYoutube()}
              disabled={!youtubeLink.trim() || resolvingLink}
              className="min-h-11 rounded-full bg-primary px-4 text-xs font-semibold text-ink disabled:opacity-45 tap"
            >
              {resolvingLink ? "Checking…" : "Preview link"}
            </button>
          </div>
          <label className="mt-2 flex min-h-10 items-center justify-between gap-3 text-xs">
            <span>YouTube start time (mm:ss)</span>
            <input
              type="text"
              inputMode="numeric"
              aria-label="YouTube start time (mm:ss)"
              value={startTime}
              onChange={(event) => {
                const value = event.target.value;
                const startAt = seconds(value);
                setStartTime(value);
                if (chosen?.source === "youtube") onChoose({ ...chosen, startSec: startAt });
                if (youtubeCandidate) setYoutubeCandidate({ ...youtubeCandidate, startSec: startAt });
                if (activeSong.current?.source === "youtube") {
                  const song = activeSong.current;
                  window.setTimeout(() => void startPreview(song, startAt), 0);
                }
              }}
              placeholder="0:00"
              className="w-20 rounded-lg bg-card px-2 py-1 text-right text-base tabular-nums outline-hidden"
            />
          </label>
        </div>

        {errorState}
        {activeSong.current?.source === "youtube" && activeKey === songKey(activeSong.current) && (
          <div ref={youtubeHost} className="mt-3 aspect-video w-full overflow-hidden rounded-xl bg-black" aria-label="YouTube song preview" />
        )}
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
        {youtubeCandidate && (
          <ul className="mt-3 space-y-1.5">{renderSong(youtubeCandidate)}</ul>
        )}
        {searching && <p className="py-5 text-center text-sm text-muted-foreground">Searching…</p>}
        {!searching && error === "none" && songs?.length === 0 && <p className="py-5 text-center text-sm text-muted-foreground">No songs found.</p>}
        {!searching && error === "none" && !query.trim() && !youtubeCandidate && (
          <p className="py-5 text-center text-sm text-muted-foreground">Search for a song or paste a YouTube link.</p>
        )}
        {!searching && error === "none" && songs && songs.length > 0 && (
          <ul className="mt-3 space-y-1.5">{songs.map(renderSong)}</ul>
        )}
      </BottomSheet>
    </>
  );
}
