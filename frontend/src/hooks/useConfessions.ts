import { useCallback, useEffect, useState } from "react";
import { confessionService, type ConfessionReportReason } from "@/services";
import type { Confession } from "@/types";

/**
 * The confessions wall for one screen: loaded once, then kept in step with
 * every change straight away (the service call follows), so loving, posting
 * and reporting never wait on the network.
 */
export function useConfessions() {
  const [items, setItems] = useState<Confession[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    void confessionService.list().then((list) => {
      if (!cancelled) setItems(list);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const post = useCallback(async (text: string, username: string) => {
    const confession = await confessionService.post(text, username);
    setItems((current) => [confession, ...(current ?? [])]);
    return confession;
  }, []);

  const toggleLove = useCallback((id: string) => {
    setItems((current) =>
      (current ?? []).map((item) =>
        item.id === id
          ? {
              ...item,
              lovedByMe: !item.lovedByMe,
              loves: Math.max(0, item.loves + (item.lovedByMe ? -1 : 1)),
            }
          : item,
      ),
    );
    void confessionService.toggleLove(id);
  }, []);

  const remove = useCallback((id: string) => {
    setItems((current) => (current ?? []).filter((item) => item.id !== id));
    void confessionService.remove(id);
  }, []);

  const report = useCallback((id: string, reason: ConfessionReportReason) => {
    setItems((current) => (current ?? []).filter((item) => item.id !== id));
    void confessionService.report(id, reason);
  }, []);

  return { items, loading: items === null, post, toggleLove, remove, report };
}
