import { useEffect, useState } from "react";

/** Screens that already showed their loading state this session. */
const loadedThisSession = new Set<string>();

/**
 * A short, realistic loading state for `key`, shown only on its first visit per
 * session. Everything is local, so this exists purely to make skeletons
 * meaningful without slowing down repeat visits.
 */
export function useSimulatedLoad(key: string, ms: number): boolean {
  const [loading, setLoading] = useState(() => !loadedThisSession.has(key));

  useEffect(() => {
    if (!loading) return;
    const timer = window.setTimeout(() => {
      loadedThisSession.add(key);
      setLoading(false);
    }, ms);
    return () => window.clearTimeout(timer);
  }, [key, ms, loading]);

  return loading;
}
