import { useState } from "react";
import { FALLBACK_PHOTO } from "@/data/fallbackPhoto";

/**
 * `src`/`onError` for an image that should show the local placeholder when it
 * has no source or its source fails to load. A new `src` is always tried afresh.
 */
export function useImageFallback(src: string | undefined): {
  src: string;
  onError: () => void;
} {
  const [failedSrc, setFailedSrc] = useState<string>();
  const resolved = src || undefined;
  const failed = !resolved || resolved === failedSrc;
  return {
    src: failed ? FALLBACK_PHOTO : resolved,
    onError: () => {
      if (resolved && !failed) setFailedSrc(resolved);
    },
  };
}
