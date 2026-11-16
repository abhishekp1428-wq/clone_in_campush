import { Music, Pause, Play, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { cn } from "@/lib/utils";
import { campusService, type MusicTrack } from "@/services";

/**
 * Choosing music for a post.
 *
 * The catalogue is whatever an operator has licensed; when it is empty this
 * renders nothing at all, because a music button with no music behind it is
 * worse than no button. The same shape takes a licensed provider later
 * (Feed.fm, Epidemic Sound, Songtradr, Lickd) without the picker changing.
 *
 * Not Spotify: their developer policy forbids synchronising their recordings
 * with video or slideshows, which is precisely what this is.
 */
export function MusicPicker({
  chosen,
  onChoose,
}: {
  chosen: MusicTrack | null;
  onChoose: (track: MusicTrack | null) => void;
}) {
  const [tracks, setTracks] = useState<MusicTrack[] | null>(null);
  const [open, setOpen] = useState(false);
  const [playing, setPlaying] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    campusService
      .music(controller.signal)
      .then(setTracks)
      // No catalogue is the same as an empty one here: the composer keeps
      // working, there is simply nothing to set a post to.
      .catch(() => setTracks([]));
    return () => controller.abort();
  }, []);

  const stop = useCallback(() => {
    audio.current?.pause();
    audio.current = null;
    setPlaying(null);
  }, []);

  useEffect(() => stop, [stop]);

  const preview = (track: MusicTrack) => {
    if (playing === track.id) return stop();
    stop();
    const player = new Audio(track.url);
    player.play().catch(() => undefined);
    audio.current = player;
    setPlaying(track.id);
  };

  if (!tracks || tracks.length === 0) return null;

  return (
    <>
      {/* Two buttons side by side, not one inside the other: a button
          nested in a button is invalid, and a role="button" span standing
          in for it has to re-implement the keyboard by hand. */}
      <div className="mt-3 flex min-h-11 w-full items-center gap-1 rounded-2xl bg-muted pr-1.5 text-sm">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-2xl px-3.5 text-left tap"
        >
          <Music className="h-4 w-4 shrink-0 text-primary-ink" aria-hidden />
          <span className="min-w-0 flex-1 truncate font-medium">
            {chosen ? `${chosen.title} · ${chosen.artist}` : "Add music"}
          </span>
        </button>
        {chosen && (
          <button
            type="button"
            onClick={() => onChoose(null)}
            aria-label="Remove music"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted-foreground tap"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        )}
      </div>

      <BottomSheet
        open={open}
        onClose={() => {
          stop();
          setOpen(false);
        }}
        title="Add music"
      >
        <ul className="space-y-1.5">
          {tracks.map((track) => (
            <li key={track.id}>
              <div
                className={cn(
                  "flex items-center gap-3 rounded-2xl px-2.5 py-2",
                  chosen?.id === track.id && "bg-primary/10 ring-1 ring-primary/40",
                )}
              >
                <button
                  type="button"
                  onClick={() => preview(track)}
                  aria-label={playing === track.id ? `Stop ${track.title}` : `Play ${track.title}`}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted"
                >
                  {playing === track.id ? (
                    <Pause className="h-4 w-4" aria-hidden />
                  ) : (
                    <Play className="h-4 w-4" aria-hidden />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    stop();
                    onChoose(track);
                    setOpen(false);
                  }}
                  className="min-w-0 flex-1 text-left"
                >
                  <span className="block truncate text-sm font-semibold">{track.title}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {track.artist}
                  </span>
                </button>
              </div>
            </li>
          ))}
        </ul>
      </BottomSheet>
    </>
  );
}
