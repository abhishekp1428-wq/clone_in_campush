import { useCallback, useMemo, useRef, useState } from "react";
import { liveSeen } from "@/lib/campus";
import type { CampusPost } from "@/services";
import {
  readStoredJson,
  STORAGE_KEYS,
  userScopedKey,
  writeStoredJson,
} from "@/services/storage";

/**
 * Which Campus stories this student has watched on this device, so the circles
 * can go quiet. It only changes how a circle looks, and it forgets a story when
 * the story expires.
 *
 * `markSeen` records it straight away, but `seen` only moves on `settle`: the
 * row re-sorts on what's seen, and it mustn't reshuffle behind an open story.
 */
export function useSeenStories(userId: string) {
  const key = userScopedKey(STORAGE_KEYS.seenStories, userId);
  const [settled, setSettled] = useState(() => liveSeen(readStoredJson(key), Date.now()));
  const latest = useRef(settled);

  const markSeen = useCallback(
    (post: CampusPost) => {
      if (latest.current[post.id] !== undefined) return;
      latest.current = { ...liveSeen(latest.current, Date.now()), [post.id]: post.expiresAt };
      writeStoredJson(key, latest.current);
    },
    [key],
  );

  const settle = useCallback(() => setSettled(latest.current), []);
  const seen = useMemo(() => new Set(Object.keys(settled)), [settled]);

  return { seen, markSeen, settle };
}
