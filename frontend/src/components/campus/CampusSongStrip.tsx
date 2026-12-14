import { Music, Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { CampusSong } from "@/services";
import { pauseCampusSongs, registerCampusSongPlayer } from "./campusSongPlayback";

export function CampusSongStrip({ song }: { song: CampusSong }) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const row = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);

  const pause = () => {
    audio.current?.pause();
    audio.current = null;
    setPlaying(false);
  };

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
  }, []);

  useEffect(() => () => {
    pause();
  }, []);

  const toggle = () => {
    if (playing) {
      pause();
      return;
    }
    if (!song.previewUrl) return;
    pauseCampusSongs();
    const player = new Audio(song.previewUrl);
    audio.current = player;
    let unregister = () => {};
    const stop = () => {
      player.pause();
      if (audio.current === player) audio.current = null;
      setPlaying(false);
      unregister();
    };
    unregister = registerCampusSongPlayer(stop);
    player.addEventListener("ended", stop, { once: true });
    player.addEventListener("ended", stop, { once: true });
    player.play().then(() => setPlaying(true)).catch(stop);
  };

  return (
    <div ref={row} className="flex min-h-12 items-center gap-2.5 bg-card px-3.5 py-2">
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
      <button
        type="button"
        onClick={toggle}
        disabled={!song.previewUrl}
        aria-label={playing ? `Pause ${song.title}` : `Play ${song.title}`}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-foreground text-background disabled:opacity-45 tap"
      >
        {playing ? <Pause className="h-4 w-4" aria-hidden /> : <Play className="h-4 w-4" aria-hidden />}
      </button>
    </div>
  );
}
