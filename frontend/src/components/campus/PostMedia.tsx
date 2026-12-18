import { Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { SafeImage } from "@/components/ui/SafeImage";
import { cn } from "@/lib/utils";
import type { ProfilePhoto } from "@/types";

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
 * down. Sound is the viewer's to turn on.
 */
export function PostMedia({
  photo,
  alt,
  className,
  loading = "lazy",
}: {
  photo: ProfilePhoto;
  alt: string;
  className?: string;
  loading?: "lazy" | "eager";
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [sound, setSound] = useState(false);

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

  useEffect(() => {
    const player = video.current;
    if (player) player.muted = !sound;
  }, [sound]);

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
      {photo.videoUrl && (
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
