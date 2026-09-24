import type { ImgHTMLAttributes, SyntheticEvent } from "react";
import { useImageFallback } from "@/hooks/useImageFallback";

type SafeImageProps = ImgHTMLAttributes<HTMLImageElement>;

/** An <img> that shows a local placeholder instead of a broken-image icon. */
export function SafeImage({ src, onError, alt, ...props }: SafeImageProps) {
  const fallback = useImageFallback(src);
  const handleError = (event: SyntheticEvent<HTMLImageElement>) => {
    fallback.onError();
    onError?.(event);
  };
  return (
    <img decoding="async" {...props} alt={alt} src={fallback.src} onError={handleError} />
  );
}
