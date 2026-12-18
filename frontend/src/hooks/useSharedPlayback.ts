import { useCallback, useEffect, useRef, useState } from "react";
import { movieById, trackOf } from "@/lib/media";
import { positionNow } from "@/lib/playback";
import { sendITunesNextOnce } from "@/lib/playback";
import { movieService, musicService } from "@/services";
import { isPlayable } from "@/services/music/MusicService";
import { resolvePreview, retryPreview } from "@/services/music/ITunesPreviewResolver";
import { useApp } from "@/state/useApp";
import type { Duo, DuoPresence, SharedPlayback } from "@/types";

/** How far this device may drift from the shared position before it's corrected (ms). */
const DRIFT_MS = 1500;
const ITUNES_DRIFT_MS = 300;

export type Medium = "music" | "movie";

/** What both players can do. */
interface Player {
  getSnapshot(): { playing: boolean; trackId?: string | null; movieId?: string | null };
  position(): number;
  play(): Promise<void>;
  pause(): void;
  seek(positionMs: number): void;
}

/**
 * Brings one player in line with the shared playback: the right item, cued at
 * the right place, playing only when the viewer plays along and it's playing.
 */
export function follow(
  player: Player,
  itemId: string,
  lengthMs: number,
  shared: SharedPlayback,
  along: boolean,
  load: () => void,
  driftMs = DRIFT_MS,
): void {
  const snapshot = player.getSnapshot();
  const cued = snapshot.trackId === itemId || snapshot.movieId === itemId;
  const target = positionNow(shared, lengthMs);
  if (!cued) load();
  else if (Math.abs(player.position() - target) > driftMs) player.seek(target);
  const shouldPlay = along && shared.playing;
  if (shouldPlay && !player.getSnapshot().playing) void player.play();
  if (!shouldPlay && player.getSnapshot().playing) player.pause();
}

export interface SharedPlaybackControls {
  /** This device plays along (the viewer chose to: sound never starts on its own). */
  listening: Readonly<Record<Medium, boolean>>;
  /** Start playing along (from a tap: the browser allows sound after one). */
  listen(media: Medium): void;
}

/**
 * Keeps this device's players with the Duo's shared playback while the Duo is
 * open. Once the viewer plays along (a tap), the player follows what the server
 * says, whoever pressed play, pause or seek. Until then it only cues the track or
 * film, silently. At a track's end it moves on (both members may say so; the
 * server moves on once). Leaving the Duo stops this device; if the other person
 * isn't around, the shared playback pauses where it is.
 */
export function useSharedPlayback(duo: Duo | undefined, presence: DuoPresence): SharedPlaybackControls {
  const { mediaCommand } = useApp();
  const [listening, setListening] = useState<Record<Medium, boolean>>({ music: false, movie: false });
  const latest = useRef({ duo, presence, listening });
  useEffect(() => {
    latest.current = { duo, presence, listening };
  });

  const listen = useCallback((media: Medium) => {
    setListening((current) => (current[media] ? current : { ...current, [media]: true }));
  }, []);

  // A new Duo: nobody plays along until they say so.
  const duoId = duo?.id;
  useEffect(() => {
    setListening({ music: false, movie: false });
  }, [duoId]);

  // The music follows the shared state: whenever its version, the track or
  // playing along changes (the rest is read fresh from `latest`).
  const music = duo?.music;
  const track = trackOf(music?.queue.find((item) => item.id === music.currentItemId));
  const musicKey = music ? `${music.playback.version}:${track?.id ?? ""}:${listening.music}` : "";
  useEffect(() => {
    const { duo: current, listening: along } = latest.current;
    if (!current || !musicKey) return;
    const shared = current.music;
    const player = musicService.player;
    const playing = trackOf(shared.queue.find((item) => item.id === shared.currentItemId));
    if (!playing) {
      if (player.getSnapshot().playing) player.pause();
      player.clearPreview?.();
      return;
    }
    if (isPlayable(playing)) {
      follow(player, playing.id, playing.durationMs, shared.playback, along.music, () =>
        player.load(playing, positionNow(shared.playback, playing.durationMs)),
      );
    } else {
      follow(player, playing.id, playing.durationMs, shared.playback, along.music, () => {
        // The resolver installs the preview URL; position is applied when it arrives.
      }, ITUNES_DRIFT_MS);
    }
  }, [musicKey]);

  // Resolve the ephemeral iTunes URL only for the current item while shared playback runs.
  const currentItemId = music?.currentItemId ?? null;
  const sharedPlaying = music?.playback.playing === true;
  useEffect(() => {
    if (!duoId || !currentItemId || !sharedPlaying || !track || track.kind !== "itunes") return;
    const item = music?.queue.find((candidate) => candidate.id === currentItemId);
    if (!item?.itunes) return;
    let live = true;
    void resolvePreview(duoId, currentItemId).then((url) => {
      const state = latest.current.duo?.music;
      if (!live || !url || state?.currentItemId !== currentItemId || !state.playback.playing) return;
      const duration = Math.min(url.durationMs, 30_000);
      musicService.player.setPreview?.(track, url.previewUrl, duration, positionNow(state.playback, duration));
    }).catch(() => undefined);
    return () => { live = false; };
  // Playback version is deliberately excluded: resolver caches and in-flight requests are item keyed.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [duoId, currentItemId, sharedPlaying, track?.kind]);

  useEffect(() => musicService.player.onAudioError?.((trackId) => {
    const current = latest.current.duo;
    const itemId = current?.music.currentItemId;
    const item = current?.music.queue.find((candidate) => candidate.id === itemId);
    if (!current || !itemId || !item?.itunes || item.trackId !== trackId) return;
    void retryPreview(current.id, itemId).then((url) => {
      const state = latest.current.duo?.music;
      const trackNow = trackOf(state?.queue.find((candidate) => candidate.id === itemId));
      if (url && trackNow?.kind === "itunes" && state?.currentItemId === itemId && state.playback.playing) {
        const duration = Math.min(url.durationMs, 30_000);
        musicService.player.setPreview?.(trackNow, url.previewUrl, duration, positionNow(state.playback, duration));
      }
    }).catch(() => undefined);
  }), []);

  // The film follows the shared state the same way.
  const movie = duo?.movie;
  const movieKey = movie ? `${movie.playback.version}:${movie.movieId ?? ""}:${listening.movie}` : "";
  useEffect(() => {
    const { duo: current, listening: along } = latest.current;
    if (!current || !movieKey) return;
    const shared = current.movie;
    const player = movieService.player;
    const film = movieById(shared.movieId);
    if (!film) {
      if (player.getSnapshot().playing) player.pause();
      return;
    }
    follow(player, film.id, film.screeningMs, shared.playback, along.movie, () =>
      player.load(film, positionNow(shared.playback, film.screeningMs)),
    );
  }, [movieKey]);

  // At the end of a track, on to the next (once, however many say so).
  useEffect(
    () =>
      musicService.player.onEnded(() => {
        const { duo: current, listening: along } = latest.current;
        const item = current?.music.currentItemId;
        if (current && item && along.music && current.music.playback.playing) {
          const queueItem = current.music.queue.find((entry) => entry.id === item);
          const send = () => mediaCommand(current.id, "music", { action: "next", fromItemId: item });
          if (queueItem?.itunes) sendITunesNextOnce(item, send);
          else send();
        }
      }),
    [mediaCommand],
  );

  // At the end of a screening, it stops for both.
  useEffect(
    () =>
      movieService.player.onEnded(() => {
        const { duo: current, listening: along } = latest.current;
        const ended = movieById(current?.movie.movieId);
        if (current && ended && along.movie && current.movie.playback.playing) {
          mediaCommand(current.id, "movie", { action: "pause", positionMs: ended.screeningMs });
        }
      }),
    [mediaCommand],
  );

  // Leaving the Duo: this device stops; the shared playback pauses if nobody's left.
  useEffect(
    () => () => {
      musicService.player.pause();
      movieService.player.pause();
      const { duo: left, presence: other, listening: along } = latest.current;
      if (!left || other.state === "online" || other.state === "in_activity") return;
      if (along.music && left.music.playback.playing) {
        mediaCommand(left.id, "music", { action: "pause" });
      }
      if (along.movie && left.movie.playback.playing) {
        mediaCommand(left.id, "movie", { action: "pause" });
      }
    },
    [mediaCommand, duoId],
  );

  return { listening, listen };
}
