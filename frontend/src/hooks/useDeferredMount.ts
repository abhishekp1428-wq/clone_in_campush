import { useEffect, useState } from "react";

/**
 * True one animation frame after `open` becomes true (false again once closed).
 * Heavy content inside a sliding sheet can wait for it: the sheet's first frame
 * stays light, and by the time the content is visible it has rendered.
 */
export function useDeferredMount(open: boolean): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!open) {
      setReady(false);
      return;
    }
    const id = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(id);
  }, [open]);
  return ready;
}
