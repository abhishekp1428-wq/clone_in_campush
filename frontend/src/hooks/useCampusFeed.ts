import { useCallback, useEffect, useRef, useState } from "react";
import { campusService, realtime, type CampusPost, type CampusReportReason } from "@/services";
import { describeError } from "@/services/api";

/**
 * The Campus feed for one screen: the first page, more as the student scrolls,
 * and the post's own changes.
 *
 * Liking, deleting and reporting move the moment they're tapped. If the server
 * refuses, only that post goes back the way it was and `onFailure` says why:
 * one refused like shouldn't replace the whole feed with an error.
 */
const STALE_AFTER_MS = 60_000;

export function useCampusFeed(onFailure: (message: string) => void) {
  const [posts, setPosts] = useState<CampusPost[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const failure = useRef(onFailure);
  failure.current = onFailure;
  const loadedAt = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    setPosts(null);
    setProblem(null);
    campusService
      .feed(null, controller.signal)
      .then((page) => {
        if (controller.signal.aborted) return;
        loadedAt.current = Date.now();
        setPosts(page.posts);
        setCursor(page.nextCursor);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setProblem(describeError(error));
      });
    return () => controller.abort();
  }, [attempt]);

  // Coming back to the app, or back online, catches up with the newest page: new
  // posts go on top, and what's on screen stays where it is. Failing is fine, the
  // feed just stays as it was.
  useEffect(() => {
    const catchUp = () => {
      if (!loadedAt.current || Date.now() - loadedAt.current < STALE_AFTER_MS) return;
      loadedAt.current = Date.now();
      campusService
        .feed(null)
        .then((page) => {
          setPosts((current) => {
            if (!current) return current;
            const fresh = new Map(page.posts.map((post) => [post.id, post]));
            const known = new Set(current.map((post) => post.id));
            return [
              ...page.posts.filter((post) => !known.has(post.id)),
              ...current.map((post) => fresh.get(post.id) ?? post),
            ];
          });
        })
        .catch(() => undefined);
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") catchUp();
    };
    document.addEventListener("visibilitychange", onVisibility);
    const off = realtime.on((event) => {
      if (event.type === "ready") catchUp();
    });
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      off();
    };
  }, []);

  // The author's own posts update live as people like them (the count only).
  useEffect(
    () =>
      realtime.on((event) => {
        if (event.type !== "campus:post:likes") return;
        setPosts((current) =>
          current?.map((post) =>
            post.id === event.postId && post.mine ? { ...post, likeCount: event.likeCount } : post,
          ) ?? current,
        );
      }),
    [],
  );

  const retry = useCallback(() => setAttempt((count) => count + 1), []);

  const loadMore = useCallback(async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await campusService.feed(cursor);
      setPosts((current) => {
        const known = new Set((current ?? []).map((post) => post.id));
        return [...(current ?? []), ...page.posts.filter((post) => !known.has(post.id))];
      });
      setCursor(page.nextCursor);
    } catch (error) {
      failure.current(describeError(error));
    } finally {
      setLoadingMore(false);
    }
  }, [cursor, loadingMore]);

  const added = useCallback((post: CampusPost) => {
    setPosts((current) => [post, ...(current ?? [])]);
  }, []);

  const setLiked = useCallback((post: CampusPost, liked: boolean) => {
    if (post.mine || post.likedByMe === liked) return;
    const change = (value: boolean) =>
      setPosts((current) =>
        current?.map((item) => (item.id === post.id ? { ...item, likedByMe: value } : item)) ??
        current,
      );
    change(liked);
    campusService.setLike(post.id, liked).catch((error: unknown) => {
      change(!liked);
      failure.current(describeError(error));
    });
  }, []);

  /** Takes a post out of the feed now, and puts it back where it was if the server refuses. */
  const without = useCallback((post: CampusPost, request: Promise<void>) => {
    let index = -1;
    setPosts((current) => {
      index = (current ?? []).findIndex((item) => item.id === post.id);
      return (current ?? []).filter((item) => item.id !== post.id);
    });
    request.catch((error: unknown) => {
      setPosts((current) => {
        const list = [...(current ?? [])];
        list.splice(Math.max(0, index), 0, post);
        return list;
      });
      failure.current(describeError(error));
    });
  }, []);

  const remove = useCallback(
    (post: CampusPost) => without(post, campusService.remove(post.id)),
    [without],
  );

  /** A report hides everything by that author for the reporter, as the server does. */
  const report = useCallback((post: CampusPost, reason: CampusReportReason) => {
    const request = campusService.report(post.id, reason);
    // Kept so a refused report doesn't leave the feed looking like it worked.
    let hidden: CampusPost[] = [];
    setPosts((current) => {
      const theirs = (item: CampusPost) => item.author.publicId === post.author.publicId;
      hidden = (current ?? []).filter(theirs);
      return (current ?? []).filter((item) => !theirs(item));
    });
    request.catch((error: unknown) => {
      // Back in the feed's own order, since a page may have arrived meanwhile.
      setPosts((current) =>
        [...(current ?? []), ...hidden].sort((a, b) => b.createdAt - a.createdAt),
      );
      failure.current(describeError(error));
    });
  }, []);

  return {
    posts,
    problem,
    retry,
    hasMore: cursor !== null,
    loadingMore,
    loadMore,
    added,
    setLiked,
    remove,
    report,
  };
}
