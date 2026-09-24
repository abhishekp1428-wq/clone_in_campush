import { useEffect, useState } from "react";

/**
 * Which of these sections is in the middle of the screen right now, for the
 * navbar's "you are here" state. One IntersectionObserver, no scroll handler.
 * `ready` says the sections are on the page (they render after the hero).
 */
export function useActiveSection(ids: readonly string[], ready: boolean): string | null {
  const [active, setActive] = useState<string | null>(null);

  useEffect(() => {
    if (!ready) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActive(entry.target.id);
        }
      },
      // A thin band across the middle of the viewport.
      { rootMargin: "-45% 0px -50% 0px" },
    );
    for (const id of ids) {
      const section = document.getElementById(id);
      if (section) observer.observe(section);
    }
    return () => observer.disconnect();
  }, [ids, ready]);

  return active;
}
