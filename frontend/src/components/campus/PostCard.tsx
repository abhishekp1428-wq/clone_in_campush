import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Clock, Gamepad2, Heart, Maximize2, MoreHorizontal, Music, Sparkles } from "lucide-react";
import { memo, useEffect, useRef, useState, type PointerEvent } from "react";
import { PostMedia } from "./PostMedia";
import { CampusSongStrip } from "./CampusSongStrip";
import { pauseCampusSongs } from "./campusSongPlayback";
import { firstName, timeLeft } from "@/lib/campus";
import { POST_RATIO } from "@/lib/crop";
import { formatTimeAgo } from "@/lib/date";
import { cn } from "@/lib/utils";
import type { CampusPost } from "@/services";
import { Avatar } from "./Avatar";

/** Two taps closer together than this are a double tap. */
const DOUBLE_TAP_MS = 300;
/** How far the finger may travel and still count as a tap, not a scroll (px). */
const TAP_SLOP = 10;

interface PostCardProps {
  post: CampusPost;
  now: number;
  onLike: (post: CampusPost, liked: boolean) => void;
  onPlay: (post: CampusPost) => void;
  /** Put this post's author back at the front of the student's deck. */
  onSeeAgain: (post: CampusPost) => void;
  onMore: (post: CampusPost) => void;
  /** Show the whole photo: the feed shows every post at one shape. */
  onView: (post: CampusPost) => void;
  /** True while this post's Play is waiting on the server. */
  inviting?: boolean;
}

/**
 * One post: who, the photo, and what you can do with it. Every photo sits in
 * the same frame, so the feed keeps an even rhythm; a tap opens the whole of it.
 * A double tap likes it with a heart that blooms and fades. How many people
 * liked a post is shown to its author only, so nobody else is counting.
 */
export const PostCard = memo(function PostCard({
  post,
  now,
  onLike,
  onPlay,
  onSeeAgain,
  onMore,
  onView,
  inviting = false,
}: PostCardProps) {
  const reduce = useReducedMotion();
  const [bursts, setBursts] = useState<number[]>([]);
  const [songVisibility, setSongVisibility] = useState(0);
  const card = useRef<HTMLElement>(null);
  const lastTap = useRef(0);
  const down = useRef<{ x: number; y: number } | null>(null);
  const opening = useRef<number | undefined>(undefined);
  const { author, photo, caption, mine, likedByMe, likeCount } = post;

  useEffect(() => {
    if (post.song?.source !== "itunes") return;
    const element = card.current;
    if (!element || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry) setSongVisibility(entry.intersectionRatio);
      },
      { threshold: Array.from({ length: 101 }, (_, step) => step / 100) },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [post.id, post.song?.source]);

  const view = () => {
    pauseCampusSongs();
    onView(post);
  };

  useEffect(() => () => window.clearTimeout(opening.current), []);

  const pressPhoto = (event: PointerEvent<HTMLDivElement>) => {
    down.current = { x: event.clientX, y: event.clientY };
  };

  const tapPhoto = (event: PointerEvent<HTMLDivElement>) => {
    const from = down.current;
    down.current = null;
    if (event.button !== 0) return;
    // A flick that scrolled the feed ends on the photo too; two of them in
    // quick succession must not read as a double tap.
    if (from === null) return;
    if (Math.abs(event.clientX - from.x) > TAP_SLOP || Math.abs(event.clientY - from.y) > TAP_SLOP) {
      lastTap.current = 0;
      return;
    }
    const at = event.timeStamp;
    if (at - lastTap.current < DOUBLE_TAP_MS) {
      // The second tap of a double tap: the first must not open the photo.
      window.clearTimeout(opening.current);
      lastTap.current = 0;
      if (mine) return;
      setBursts((current) => [...current, at]);
      onLike(post, true);
      return;
    }
    lastTap.current = at;
    opening.current = window.setTimeout(view, DOUBLE_TAP_MS);
  };

  return (
    <article ref={card} className="on-paper overflow-hidden rounded-[0.9rem] bg-background card-shadow">
      <header className="flex items-center gap-3 px-3.5 py-3">
        <Avatar person={author} className="h-10 w-10 text-base ring-2 ring-primary/25 ring-offset-2 ring-offset-card" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold leading-tight">
            {author.name}
            {mine && <span className="font-normal text-muted-foreground"> · You</span>}
          </span>
          <span className="block truncate text-[0.79rem] text-muted-foreground">
            {formatTimeAgo(post.createdAt, now)}
          </span>
        </span>
        <span
          className="flex shrink-0 items-center gap-1 rounded-full bg-primary/10 px-2 py-1 text-[0.75rem] font-medium tabular-nums text-primary-ink ring-1 ring-inset ring-primary/40"
          title="Posts disappear a day after they're shared"
        >
          <Clock className="h-3 w-3" aria-hidden />
          {timeLeft(post.expiresAt, now)}
        </span>
        <button
          type="button"
          onClick={() => onMore(post)}
          aria-label={mine ? "Options for your post" : `Options for ${firstName(author.name)}'s post`}
          className="-mr-1.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted"
        >
          <MoreHorizontal className="h-[1.1rem] w-[1.1rem]" />
        </button>
      </header>

      <div
        data-testid="post-photo"
        className="relative w-full touch-manipulation select-none overflow-hidden bg-muted"
        style={{ aspectRatio: POST_RATIO }}
        onPointerDown={pressPhoto}
        onPointerUp={tapPhoto}
        onPointerCancel={() => (down.current = null)}
      >
        <PostMedia
          photo={photo}
          music={post.music}
          alt={caption ? `${firstName(author.name)}: ${caption}` : `Photo from ${firstName(author.name)}`}
        />
        <button
          type="button"
        onClick={view}
          onPointerDown={(event) => event.stopPropagation()}
          onPointerUp={(event) => event.stopPropagation()}
          aria-label="View the full photo"
          className="absolute bottom-2 right-2 flex h-9 w-9 items-center justify-center rounded-full bg-black/45 text-white tap"
        >
          <Maximize2 className="h-4 w-4" aria-hidden />
        </button>
        <AnimatePresence>
          {bursts.map((id) => (
            <motion.span
              key={id}
              aria-hidden
              className="pointer-events-none absolute inset-0 flex items-center justify-center"
              initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.3 }}
              animate={
                reduce
                  ? { opacity: [0, 1, 0] }
                  : { opacity: [0, 1, 1, 0], scale: [0.3, 1.18, 1, 1.06], y: [0, 0, 0, -24] }
              }
              transition={{ duration: 0.9, times: [0, 0.28, 0.62, 1], ease: "easeOut" }}
              onAnimationComplete={() => setBursts((current) => current.filter((b) => b !== id))}
            >
              <Heart className="h-24 w-24 fill-white text-white drop-shadow-[0_6px_24px_rgba(0,0,0,0.35)]" />
            </motion.span>
          ))}
        </AnimatePresence>
      </div>

      {post.song && <CampusSongStrip postId={post.id} song={post.song} visibilityRatio={songVisibility} />}

      <div className="flex items-center gap-1 px-2 pt-1.5">
        {mine ? (
          <span className="flex min-h-10 items-center gap-1.5 px-2 text-[0.8rem]">
            <Heart className="h-[1.2rem] w-[1.2rem] fill-primary text-primary" aria-hidden />
            {/* One run of text, so it reads as a sentence rather than "0likes". */}
            <span className="text-muted-foreground">
              <span className="font-semibold tabular-nums text-foreground">{likeCount ?? 0}</span>{" "}
              {likeCount === 1 ? "like" : "likes"} · only you see this
            </span>
          </span>
        ) : (
          <>
            <motion.button
              type="button"
              onClick={() => onLike(post, !likedByMe)}
              whileTap={reduce ? undefined : { scale: 0.86 }}
              aria-pressed={likedByMe}
              aria-label={likedByMe ? "Liked" : "Like"}
              className="flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-muted"
            >
              {/* A fresh key replays the pop each time it's liked. */}
              <motion.span
                key={likedByMe ? "on" : "off"}
                initial={reduce || !likedByMe ? false : { scale: 0.5 }}
                animate={{ scale: 1 }}
                transition={{ type: "spring", stiffness: 520, damping: 18 }}
              >
                <Heart
                  className={cn(
                    "h-[1.35rem] w-[1.35rem] transition-colors",
                    likedByMe ? "fill-primary text-primary" : "text-foreground",
                  )}
                />
              </motion.span>
            </motion.button>
            {/* Discover is the only way to reach anyone and a pass is final,
                so this is the way back for a face the student recognises
                here and wishes they had not passed on. */}
            <button
              type="button"
              onClick={() => onSeeAgain(post)}
              aria-label={`See ${firstName(author.name)} in Discover`}
              className="ml-auto flex h-10 w-10 items-center justify-center rounded-full text-foreground transition-colors hover:bg-muted"
            >
              <Sparkles className="h-[1.2rem] w-[1.2rem]" aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => onPlay(post)}
              disabled={inviting}
              className="flex min-h-9 items-center gap-1.5 rounded-full bg-foreground px-3.5 text-[0.85rem] font-semibold text-background transition-opacity disabled:opacity-50 tap"
            >
              <Gamepad2 className="h-4 w-4" aria-hidden />
              {inviting ? "Asking…" : `Play with ${firstName(author.name)}`}
            </button>
          </>
        )}
      </div>

      {/* The track it is set to, named the way a story names it: a post
          with music is never silent-looking in a feed scrolled with the
          sound off. */}
      {post.music && (
        <p className="flex items-center gap-1.5 px-3.5 pt-1 text-[0.78rem] text-muted-foreground">
          <Music className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span className="truncate">
            {post.music.title} · {post.music.artist}
          </span>
        </p>
      )}
      {caption && (
        <p className="wrap-break-word px-3.5 pb-3.5 pt-1 text-[0.88rem] leading-snug">
          <span className="font-semibold">{firstName(author.name)}</span> {caption}
        </p>
      )}
      {!caption && <div className="h-2.5" />}
    </article>
  );
});
