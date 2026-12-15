import { Music, Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "framer-motion";
import type { CampusSong } from "@/services";
import {
  registerCampusSong,
  toggleCampusMusicMute,
  unlockCampusSound,
  type EntryState,
} from "./campusSongPlayback";

const STILL: EntryState = {
  visible: false,
  active: false,
  audioReady: false,
  playing: false,
  soundUnlocked: false,
  muted: false,
  progress: 0,
};

export function CampusSongStrip({
  postId,
  song,
  visibilityRatio,
}: {
  postId: string;
  song: CampusSong;
  visibilityRatio: number;
}) {
  const reduceMotion = useReducedMotion();
  const [state, setState] = useState(STILL);
  const registration = useRef<ReturnType<typeof registerCampusSong> | null>(null);

  useEffect(() => {
    if (song.source !== "itunes") return;
    const current = registerCampusSong(postId, setState);
    registration.current = current;
    return () => {
      registration.current = null;
      current.unregister();
    };
  }, [postId, song.source]);

  useEffect(() => {
    registration.current?.setVisibility(visibilityRatio);
  }, [visibilityRatio, song.source]);

  const isCurrentVisible = song.source === "itunes" && state.active && state.visible;
  const showTapHint = isCurrentVisible && state.audioReady && (!state.soundUnlocked || !state.playing);

  return (
    <div className="bg-card px-3.5 py-2">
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
          <>
            <span className="max-w-28 text-right text-[0.62rem] leading-tight text-muted-foreground">
              <a href={song.link} target="_blank" rel="noreferrer" className="underline">Apple Music</a>
              <span className="block">provided courtesy of iTunes</span>
            </span>
            <button
              type="button"
              onClick={toggleCampusMusicMute}
              aria-label={state.muted ? "Unmute music" : "Mute music"}
              aria-pressed={state.muted}
              className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted-foreground tap"
            >
              {state.muted ? <VolumeX className="h-4 w-4" aria-hidden /> : <Volume2 className="h-4 w-4" aria-hidden />}
              {reduceMotion === false && state.playing && (
                <svg className="pointer-events-none absolute h-9 w-9 -rotate-90" viewBox="0 0 36 36" aria-hidden>
                  <circle
                    cx="18"
                    cy="18"
                    r="16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeDasharray={`${(state.progress / 30) * 100.5} 100.5`}
                  />
                </svg>
              )}
            </button>
          </>
        )}
      </div>
      {showTapHint && (
        <button
          type="button"
          onClick={unlockCampusSound}
          className="mt-1 block w-full text-center text-[0.68rem] text-muted-foreground tap"
        >
          Tap for sound
        </button>
      )}
    </div>
  );
}
