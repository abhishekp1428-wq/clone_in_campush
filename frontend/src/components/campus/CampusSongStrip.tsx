import { Music, Pause, Play } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { CampusSong } from "@/services";
import { campusService } from "@/services";
import { pauseCampusSongs, registerCampusSongPlayer } from "./campusSongPlayback";

interface YoutubePlayer {
  destroy(): void;
  playVideo(): void;
  pauseVideo(): void;
  stopVideo(): void;
}

interface YoutubeApi {
  Player: new (
    target: HTMLElement,
    options: {
      videoId: string;
      playerVars: Record<string, number>;
      events: {
        onReady: (event: { target: YoutubePlayer }) => void;
        onStateChange: (event: { data: number }) => void;
        onError: () => void;
      };
    },
  ) => YoutubePlayer;
  PlayerState: { PLAYING: number; ENDED: number };
}

declare global {
  interface Window {
    YT?: YoutubeApi;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let youtubeApi: Promise<YoutubeApi> | null = null;

function loadYoutubeApi(): Promise<YoutubeApi> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (youtubeApi) return youtubeApi;
  youtubeApi = new Promise((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previous?.();
      if (window.YT) resolve(window.YT);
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

export function CampusSongStrip({ postId, song }: { postId: string; song: CampusSong }) {
  const row = useRef<HTMLDivElement>(null);
  const playerHost = useRef<HTMLDivElement>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const youtubePlayer = useRef<YoutubePlayer | null>(null);
  const unregister = useRef<(() => void) | null>(null);
  const clock = useRef<number | null>(null);
  const cutoff = useRef<number | null>(null);
  const startedRef = useRef(false);
  const generation = useRef(0);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [error, setError] = useState(false);
  const [progress, setProgress] = useState(0);

  const clearTimers = useCallback(() => {
    if (clock.current !== null) window.clearInterval(clock.current);
    if (cutoff.current !== null) window.clearTimeout(cutoff.current);
    clock.current = null;
    cutoff.current = null;
  }, []);

  const pause = useCallback(() => {
    generation.current += 1;
    clearTimers();
    startedRef.current = false;
    audio.current?.pause();
    audio.current = null;
    youtubePlayer.current?.stopVideo();
    youtubePlayer.current?.destroy();
    youtubePlayer.current = null;
    unregister.current?.();
    unregister.current = null;
    setPlaying(false);
    setLoading(false);
    setProgress(0);
  }, [clearTimers]);

  const startProgress = useCallback(() => {
    clearTimers();
    startedRef.current = true;
    const started = Date.now();
    setPlaying(true);
    setLoading(false);
    setBlocked(false);
    setError(false);
    setProgress(0);
    clock.current = window.setInterval(() => {
      setProgress(Math.min(30, (Date.now() - started) / 1000));
    }, 250);
    cutoff.current = window.setTimeout(pause, 30_000);
  }, [clearTimers, pause]);

  useEffect(() => {
    const element = row.current;
    if (!element || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry && !entry.isIntersecting) pause();
      },
      { threshold: 0.1 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [pause]);

  useEffect(() => () => pause(), [pause]);

  const playYoutube = async (
    youtubeId: string,
    startSec: number,
    endSec: number,
    playGeneration: number,
  ) => {
    if (!playerHost.current) return;
    setLoading(true);
    const api = await loadYoutubeApi();
    if (!playerHost.current || playGeneration !== generation.current) return;
    const player = new api.Player(playerHost.current, {
      videoId: youtubeId,
      playerVars: { autoplay: 1, controls: 1, rel: 0, playsinline: 1, start: startSec, end: endSec },
      events: {
        onReady: ({ target }) => {
          youtubePlayer.current = target;
          target.playVideo();
          window.setTimeout(() => {
            if (!youtubePlayer.current || startedRef.current) return;
            setBlocked(true);
            setLoading(false);
          }, 1200);
        },
        onStateChange: ({ data }) => {
          if (data === api.PlayerState.PLAYING) startProgress();
          if (data === api.PlayerState.ENDED) pause();
        },
        onError: () => {
          setLoading(false);
          setError(true);
        },
      },
    });
    youtubePlayer.current = player;
  };

  const toggle = async () => {
    if (playing) {
      pause();
      return;
    }
    if (blocked && audio.current) {
      try {
        await audio.current.play();
        startProgress();
      } catch {
        setBlocked(true);
      }
      return;
    }
    if (blocked && youtubePlayer.current) {
      youtubePlayer.current.playVideo();
      return;
    }
    pauseCampusSongs();
    const playGeneration = generation.current;
    unregister.current = registerCampusSongPlayer(pause);
    setLoading(true);
    setError(false);
    try {
      const playback = await campusService.playback(postId);
      if (playGeneration !== generation.current) return;
      if (playback.source === "itunes" && playback.previewUrl) {
        const player = new Audio(playback.previewUrl);
        audio.current = player;
        player.currentTime = playback.startSec;
        player.addEventListener("ended", pause, { once: true });
        cutoff.current = window.setTimeout(pause, 30_000);
        try {
          await player.play();
          startProgress();
        } catch {
          clearTimers();
          setLoading(false);
          setBlocked(true);
        }
      } else if (playback.source === "youtube" && playback.youtubeId) {
        await playYoutube(
          playback.youtubeId,
          playback.startSec,
          playback.endSec,
          playGeneration,
        );
      } else {
        throw new Error("Playback is unavailable.");
      }
    } catch {
      if (playGeneration !== generation.current) return;
      pause();
      setError(true);
    }
  };

  return (
    <div ref={row} className="bg-card px-3.5 py-2">
      <div className="flex min-h-12 items-center gap-2.5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-foreground text-background">
          {song.artworkUrl ? (
            <img src={song.artworkUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            <Music className="h-4 w-4" aria-hidden />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-xs font-semibold">{song.title}</span>
          <span className="block truncate text-[0.7rem] text-muted-foreground">{song.artist}</span>
        </span>
        {song.source === "itunes" && (
          <span className="max-w-28 text-right text-[0.62rem] leading-tight text-muted-foreground">
            <a href={song.link} target="_blank" rel="noreferrer" className="underline">Apple Music</a>
            <span className="block">provided courtesy of iTunes</span>
          </span>
        )}
        <button
          type="button"
          onClick={() => void toggle()}
          aria-label={playing ? `Pause ${song.title}` : blocked ? "Tap to play" : `Play ${song.title}`}
          className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-foreground text-background tap"
        >
          {playing ? <Pause className="h-4 w-4" aria-hidden /> : <Play className="h-4 w-4" aria-hidden />}
          {progress > 0 && (
            <span
              aria-label={`${Math.floor(progress)} of 30 seconds played`}
              className="absolute -bottom-1 left-0 h-0.5 rounded-full bg-primary"
              style={{ width: `${(progress / 30) * 100}%` }}
            />
          )}
        </button>
      </div>
      {blocked && <p className="mt-1 text-center text-xs text-muted-foreground">Tap to play</p>}
      {error && <p className="mt-1 text-center text-xs text-muted-foreground">Preview unavailable. Try again.</p>}
      {loading && <p className="mt-1 text-center text-xs text-muted-foreground">Loading preview…</p>}
      {song.source === "youtube" && (
        <div
          ref={playerHost}
          hidden={!loading && !playing && !blocked}
          className="mt-2 aspect-video w-full overflow-hidden rounded-xl"
        />
      )}
    </div>
  );
}
