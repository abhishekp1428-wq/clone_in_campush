import { useEffect, useRef, useState, type RefObject } from "react";

/**
 * Whether the page has scrolled past a sentinel element. Uses an
 * IntersectionObserver, so nothing runs on each scroll frame. Put the returned
 * ref on an invisible element at the top of the page.
 */
export function useScrolledPast<T extends Element>(): [
  ref: RefObject<T | null>,
  scrolled: boolean,
] {
  const ref = useRef<T>(null);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry) setScrolled(!entry.isIntersecting);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return [ref, scrolled];
}
