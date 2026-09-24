import { useState, type ImgHTMLAttributes } from "react";
import { useImageFallback } from "@/hooks/useImageFallback";
import { cn } from "@/lib/utils";

interface PhotoProps extends Omit<ImgHTMLAttributes<HTMLImageElement>, "src"> {
  src: string | undefined;
  alt: string;
  /** Classes for the wrapper, which shows a soft shimmer until the image loads. */
  frameClassName?: string;
}

/**
 * A profile photo: shimmer while loading, a gentle fade-in once decoded, and the
 * local placeholder if the image is missing or fails. Fills its wrapper.
 */
export function Photo({ src, alt, className, frameClassName, ...props }: PhotoProps) {
  const fallback = useImageFallback(src);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const loaded = loadedSrc === fallback.src;

  return (
    <span className={cn("relative block overflow-hidden", !loaded && "shimmer", frameClassName)}>
      <img
        // Decode off the main thread, so a new card's photos never stall a swipe.
        decoding="async"
        {...props}
        src={fallback.src}
        alt={alt}
        draggable={false}
        onLoad={() => setLoadedSrc(fallback.src)}
        onError={fallback.onError}
        className={cn(
          "h-full w-full object-cover transition-opacity duration-300",
          loaded ? "opacity-100" : "opacity-0",
          className,
        )}
      />
    </span>
  );
}
