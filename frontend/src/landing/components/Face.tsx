import { SafeImage } from "@/components/ui/SafeImage";
import { cn } from "@/lib/utils";
import { photoAt, THUMB_MAX_PX } from "../photos";

interface FaceProps {
  src: string | undefined;
  /** The largest side it's shown at, in CSS pixels. */
  px: number;
  className?: string;
}

/**
 * A photo on the landing page: lazy, sized for where it's shown, decoded off
 * the main thread, and — unlike the app's Photo — without a loading shimmer.
 * Offscreen, lazy images don't load until they're near, so a shimmer would
 * animate forever.
 */
export function Face({ src, px, className }: FaceProps) {
  return (
    <SafeImage
      src={photoAt(src, px <= THUMB_MAX_PX ? "thumb" : "card")}
      alt=""
      loading="lazy"
      decoding="async"
      width={px}
      height={px}
      className={cn("bg-muted object-cover", className)}
    />
  );
}
