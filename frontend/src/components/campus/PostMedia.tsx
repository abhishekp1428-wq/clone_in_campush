import { Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { SafeImage } from "@/components/ui/SafeImage";
import { cn } from "@/lib/utils";
import type { PostMusic } from "@/services";
import type { ProfilePhoto } from "@/types";
import { registerCampusSongPlayer } from "./campusSongPlayback";

/**
 * Only one post in the feed makes sound at a time: two tracks over each other
 * is a feed people close. Turning one on turns the rest off.
 */
const silence = new Set<() => void>();

/**
 * The picture, or the video, that a post is.
 *
 * Both arrive in one shape: a video's `url` is its poster frame, so there is
 * never a hole where media should be — a frame shows while the file loads,
 * and shows for good if it never does.
 *
 * A video plays while its card is on screen and stops when it is not, because
 * an off-screen video still spends a student's data. It starts silent, since a
 * feed that makes noise on its own is a feed people scroll with the phone face
 * down. Sound is the viewer's to turn on, and one control turns it on: the
 * track the author chose if there is one, the video's own sound if there is not.
 */
export function PostMedia({
  photo,
  alt,
  music = null,
  className,
  loading = "lazy",
}: {
  photo: ProfilePhoto;
  alt: string;
  /** The track this post is set to, which is its sound when it has one. */
  music?: PostMusic | null;
  className?: string;
  loading?: "lazy" | "eager";
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [sound, setSound] = useState(false);
  const trackUrl = music?.url ?? null;
  const trackStart = music?.startMs ?? 0;

  // On screen it plays, off screen it stops. Threshold at half, so the card
  // being scrolled past is the one playing, not the two either side of it.
  useEffect(() => {
    const player = video.current;
    if (!player) return;
    if (typeof IntersectionObserver === "undefined") {
      player.play().catch(() => undefined);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        // A browser that refuses to play leaves the poster up, which is a fine
        // thing to be looking at.
        if (entry.isIntersecting) player.play().catch(() => undefined);
        else player.pause();
      },
      { threshold: 0.5 },
    );
    observer.observe(player);
    return () => observer.disconnect();
  }, [photo.videoUrl]);

  useEffect(() => {
    if (!sound) return;
    const off = () => setSound(false);
    for (const other of silence) other();
    silence.add(off);
    return () => {
      silence.delete(off);
    };
  }, [sound]);

  // The author's track, cued where they started it. Never without a tap: a
  // browser would refuse it anyway, and it would deserve to.
  useEffect(() => {
    if (!trackUrl || !sound) return;
    const player = new Audio(trackUrl);
    player.currentTime = trackStart / 1000;
    player.loop = true;
    player.play().catch(() => undefined);
    let unregister = () => {};
    const stop = () => {
      player.pause();
      player.src = "";
      setSound(false);
      unregister();
    };
    unregister = registerCampusSongPlayer(stop);
    return () => {
      player.pause();
      player.src = "";
      unregister();
    };
  }, [trackUrl, trackStart, sound]);

  // A post set to a track keeps the video silent under it, the way the author
  // heard it while they were posting.
  useEffect(() => {
    const player = video.current;
    if (player) player.muted = !sound || Boolean(trackUrl);
  }, [sound, trackUrl]);

  return (
    <>
      {photo.videoUrl ? (
        <video
          ref={video}
          src={photo.videoUrl}
          poster={photo.url}
          muted
          loop
          playsInline
          controls={false}
          preload="metadata"
          aria-label={alt}
          className={cn("h-full w-full object-cover", className)}
        />
      ) : (
        <SafeImage
          src={photo.url}
          alt={alt}
          draggable={false}
          loading={loading}
          className={cn("h-full w-full object-cover", className)}
        />
      )}
      {(photo.videoUrl || trackUrl) && (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            setSound((on) => !on);
          }}
          onPointerDown={(event) => event.stopPropagation()}
          onPointerUp={(event) => event.stopPropagation()}
          aria-label={sound ? "Turn sound off" : "Turn sound on"}
          className="absolute bottom-2 left-2 flex h-9 w-9 items-center justify-center rounded-full bg-black/45 text-white tap"
        >
          {sound ? (
            <Volume2 className="h-4 w-4" aria-hidden />
          ) : (
            <VolumeX className="h-4 w-4" aria-hidden />
          )}
        </button>
      )}
    </>
  );
}
