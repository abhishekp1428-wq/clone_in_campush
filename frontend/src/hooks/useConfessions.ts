import { useCallback, useEffect, useRef, useState } from "react";
import { confessionService, type ConfessionReportReason, type ConfessionSort } from "@/services";
import { describeError } from "@/services/api";
import type { Confession } from "@/types";

/**
 * The confessions wall for one screen.
 *
 * The wall is the college's, on the server, so this screen has the three states
 * a network gives it: loading, loaded and failed-with-a-retry. Loving, deleting
 * and reporting still move the moment they are tapped, but each one puts the
 * wall back if the server refuses — the old code fired and forgot, which left a
 * love counted on screen that no one else could see.
 */
export function useConfessions(sort: ConfessionSort = "latest") {
  const [items, setItems] = useState<Confession[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  // The optimistic handlers read the list without re-creating themselves.
  const latest = useRef<Confession[] | null>(null);
  latest.current = items;

  useEffect(() => {
    const controller = new AbortController();
    setItems(null);
    setProblem(null);
    confessionService
      .list(sort, controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) setItems(list);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setProblem(describeError(error));
      });
    return () => controller.abort();
  }, [sort, attempt]);

  const retry = useCallback(() => setAttempt((count) => count + 1), []);

  /** Puts the wall back as it was before an optimistic change the server refused. */
  const revert = useCallback((before: Confession[] | null, error: unknown) => {
    setItems(before);
    setProblem(describeError(error));
  }, []);

  const post = useCallback(async (text: string) => {
    // Awaited, not optimistic: the server checks the text and may refuse it
    // for naming someone, and the composer needs to say so.
    const confession = await confessionService.post(text);
    setItems((current) => [confession, ...(current ?? [])]);
    return confession;
  }, []);

  const toggleLove = useCallback(
    (id: string) => {
      const before = latest.current;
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
      confessionService.toggleLove(id).catch((error: unknown) => revert(before, error));
    },
    [revert],
  );

  const remove = useCallback(
    (id: string) => {
      const before = latest.current;
      setItems((current) => (current ?? []).filter((item) => item.id !== id));
      confessionService.remove(id).catch((error: unknown) => revert(before, error));
    },
    [revert],
  );

  const report = useCallback(
    (id: string, reason: ConfessionReportReason) => {
      const before = latest.current;
      setItems((current) => (current ?? []).filter((item) => item.id !== id));
      confessionService.report(id, reason).catch((error: unknown) => revert(before, error));
    },
    [revert],
  );

  return {
    items,
    loading: items === null && problem === null,
    problem,
    retry,
    post,
    toggleLove,
    remove,
    report,
  };
}
