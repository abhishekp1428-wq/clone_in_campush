import {
  animate,
  AnimatePresence,
  motion,
  useIsPresent,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useTransform,
  type MotionValue,
} from "framer-motion";
import {
  Eye,
  Gamepad2,
  Heart,
  Loader2,
  MoreHorizontal,
  Music,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { SafeImage } from "@/components/ui/SafeImage";
import { useScrollLock } from "@/hooks/useScrollLock";
import {
  firstName,
  startOfGroup,
  stepPerson,
  stepStory,
  type StoryAt,
  type StoryGroup,
} from "@/lib/campus";
import { formatTimeAgo } from "@/lib/date";
import { EASE_OUT_QUINT, SPRING } from "@/lib/motion";
import { cn } from "@/lib/utils";
import type { CampusPost } from "@/services";
import { Avatar } from "./Avatar";

/** How long a photo story stays up before moving on. */
const STORY_MS = 5_000;
/** No story runs longer than this, whatever length a server claims. */
const LONGEST_STORY_MS = 31_000;
/** How long the screen takes to open from a circle, or to leave. */
const OPEN_S = 0.24;
/** A press shorter than this is a tap; longer, it was held to look at the photo. */
const TAP_MS = 250;
/** Held this long, the bars and buttons step aside so the photo is all that's left. */
const HIDE_CHROME_MS = 200;
/** How far a finger moves before it's a swipe and not a shaky tap (px). */
const SWIPE_SLOP = 10;
/** The left part of the photo goes back; the rest goes forward, as tapping right is the habit. */
const BACK_ZONE = 0.3;
/** Dragged this far down the story closes (px), or sooner if flicked. */
const DISMISS_PX = 120;
const FLICK_PX_PER_MS = 0.6;
/** Dragged this far sideways it moves to the next person (px). */
const SWIPE_PX = 70;
/** The drag down that takes the story all the way to its smallest and faintest. */
const DRAG_RANGE_PX = 320;

interface StoryViewerProps {
  groups: readonly StoryGroup[];
  /** The publicId of whoever's circle was tapped. */
  startWith: string;
  now: number;
  /** Something is open on top of the story (the report sheet). */
  paused?: boolean;
  /** The circle it opened from: the viewer grows out of it and shrinks back. */
  origin?: DOMRect | null;
  /** True while an invite to this story's author is waiting on the server. */
  inviting?: boolean;
  onClose: () => void;
  onSeen: (post: CampusPost) => void;
  onLike: (post: CampusPost, liked: boolean) => void;
  onPlay: (post: CampusPost) => void;
  /** Put this story's author back at the front of the student's deck. */
  onSeeAgain: (post: CampusPost) => void;
  /** Their own story: who watched it. */
  onWhoWatched: (post: CampusPost) => void;
  onMore: (post: CampusPost) => void;
  /** The last person is close: load more of the feed if there is any. */
  onNearEnd: () => void;
}

/**
 * The Campus row of circles, opened: one person's posts one after another, each
 * for a few seconds, then the next person's. Tap to skip, hold to look, swipe
 * sideways for the next person, swipe down to leave.
 */
export function StoryViewer({
  groups,
  startWith,
  now,
  paused = false,
  origin = null,
  inviting = false,
  onClose,
  onSeen,
  onLike,
  onPlay,
  onSeeAgain,
  onWhoWatched,
  onMore,
  onNearEnd,
}: StoryViewerProps) {
  const reduce = useReducedMotion() ?? false;
  const shell = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const [at, setAt] = useState<StoryAt | null>(() => {
    const group = groups.find((candidate) => candidate.author.publicId === startWith);
    return group ? startOfGroup(group) : null;
  });
  // Bumped to restart the current story from the top.
  const [run, setRun] = useState(0);
  const [direction, setDirection] = useState(1);

  const dragY = useMotionValue(0);
  const dim = useTransform(dragY, [0, DRAG_RANGE_PX], [1, 0.25]);
  const shrink = useTransform(dragY, [0, DRAG_RANGE_PX], [1, 0.86]);
  const dragged = useMotionTemplate`translate3d(0, ${dragY}px, 0) scale(${shrink})`;

  useScrollLock(true);

  const group = groups.find((candidate) => candidate.author.publicId === at?.author);
  const post = group?.stories.find((candidate) => candidate.id === at?.story);

  // Grow from the circle that was tapped, and go back into it on the way out.
  useLayoutEffect(() => {
    const element = shell.current;
    if (!element || !origin) return;
    const box = element.getBoundingClientRect();
    const x = origin.left + origin.width / 2 - box.left;
    const y = origin.top + origin.height / 2 - box.top;
    element.style.transformOrigin = `${x}px ${y}px`;
  }, [origin]);

  // A deleted or reported post can take the person, or just this story, away.
  useEffect(() => {
    if (!group) onClose();
    else if (!post) setAt(startOfGroup(group));
  }, [group, onClose, post]);

  useEffect(() => {
    const index = groups.findIndex((candidate) => candidate.author.publicId === at?.author);
    if (index >= groups.length - 2) onNearEnd();
  }, [at?.author, groups, onNearEnd]);

  const go = useCallback(
    (next: StoryAt | null, towards: number) => {
      if (next === null) {
        onClose();
        return;
      }
      if (next.story === at?.story) setRun((count) => count + 1);
      else {
        setDirection(towards);
        setAt(next);
      }
    },
    [at?.story, onClose],
  );

  const forward = useCallback(() => {
    if (at) go(stepStory(groups, at, 1), 1);
  }, [at, go, groups]);
  const back = useCallback(() => {
    if (at) go(stepStory(groups, at, -1), -1);
  }, [at, go, groups]);

  /** False when there's nobody further that way and the swipe should spring back. */
  const swipePerson = useCallback(
    (towards: 1 | -1) => {
      if (!at) return false;
      const next = stepPerson(groups, at, towards);
      if (next === null && towards === -1) return false;
      go(next, towards);
      return true;
    },
    [at, go, groups],
  );

  useEffect(() => {
    closeButton.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (paused) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      else if (event.key === "ArrowRight") forward();
      else if (event.key === "ArrowLeft") back();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [back, forward, onClose, paused]);

  // Having the next photo ready makes moving on feel like nothing had to load.
  useEffect(() => {
    if (!at) return;
    const next = stepStory(groups, at, 1);
    const photo = groups
      .find((candidate) => candidate.author.publicId === next?.author)
      ?.stories.find((candidate) => candidate.id === next?.story)?.photo;
    if (photo) new Image().src = photo.url;
  }, [at, groups]);

  const endDrag = (distance: number, speed: number) => {
    if (distance > DISMISS_PX || speed > FLICK_PX_PER_MS) onClose();
    else void animate(dragY, 0, SPRING.snap);
  };

  return (
    <motion.div
      ref={shell}
      initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.9 }}
      transition={{ duration: OPEN_S, ease: EASE_OUT_QUINT }}
      // Below an invite banner (z-40), which can't wait, and any sheet (z-50);
      // above the bottom nav (z-30).
      className="fixed inset-0 z-35"
      role="dialog"
      aria-modal="true"
      aria-label={group ? `${group.mine ? "Your" : `${firstName(group.author.name)}'s`} story` : "Story"}
    >
      <motion.div aria-hidden className="absolute inset-0 bg-black" style={{ opacity: dim }} />
      <motion.div className="absolute inset-0 overflow-hidden" style={{ transform: dragged }}>
        <AnimatePresence initial={false} custom={direction}>
          {group && post && (
            <StoryPage
              key={group.author.publicId}
              group={group}
              post={post}
              run={run}
              now={now}
              direction={direction}
              reduce={reduce}
              paused={paused}
              inviting={inviting}
              dragY={dragY}
              closeButton={closeButton}
              onForward={forward}
              onBack={back}
              onSwipePerson={swipePerson}
              onEndDrag={endDrag}
              onClose={onClose}
              onSeen={onSeen}
              onLike={onLike}
              onPlay={onPlay}
              onSeeAgain={onSeeAgain}
              onWhoWatched={onWhoWatched}
              onMore={onMore}
            />
          )}
        </AnimatePresence>
      </motion.div>
    </motion.div>
  );
}

interface StoryPageProps {
  group: StoryGroup;
  post: CampusPost;
  run: number;
  now: number;
  direction: number;
  reduce: boolean;
  paused: boolean;
  inviting: boolean;
  dragY: MotionValue<number>;
  closeButton: React.RefObject<HTMLButtonElement | null>;
  onForward: () => void;
  onBack: () => void;
  onSwipePerson: (towards: 1 | -1) => boolean;
  onEndDrag: (distance: number, speed: number) => void;
  onClose: () => void;
  onSeen: (post: CampusPost) => void;
  onLike: (post: CampusPost, liked: boolean) => void;
  onPlay: (post: CampusPost) => void;
  onSeeAgain: (post: CampusPost) => void;
  onWhoWatched: (post: CampusPost) => void;
  onMore: (post: CampusPost) => void;
}

interface Press {
  id: number;
  x: number;
  y: number;
  at: number;
  /** Set once the finger has clearly gone one way. */
  axis: "x" | "y" | null;
  lastY: number;
  lastAt: number;
  speed: number;
}

/** One person's stories. People slide past each other; stories within a person just cut. */
function StoryPage({
  group,
  post,
  run,
  now,
  direction,
  reduce,
  paused,
  inviting,
  dragY,
  closeButton,
  onForward,
  onBack,
  onSwipePerson,
  onEndDrag,
  onClose,
  onSeen,
  onLike,
  onPlay,
  onSeeAgain,
  onWhoWatched,
  onMore,
}: StoryPageProps) {
  const present = useIsPresent();
  const page = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const clock = useRef<Animation | null>(null);
  const press = useRef<Press | null>(null);
  const hideChrome = useRef<number | undefined>(undefined);
  const dragX = useMotionValue(0);
  const video = useRef<HTMLVideoElement>(null);
  const [loadedId, setLoadedId] = useState<string | null>(null);
  // Whether this story is wanted with sound. A track the author chose is,
  // because they chose it and opening a story is the tap that asked for it.
  // A video's own sound is not: what a phone recorded is unpredictable, and
  // a browser would refuse to autoplay it unmuted anyway.
  const [sound, setSound] = useState(() => post.music !== null);

  // The post's music plays while its story is the one on screen, from where
  // its author started it, and stops the moment the story does, or the moment
  // the viewer asks for quiet. Never started without a tap: opening a story
  // is the tap.
  const music = post.music;
  useEffect(() => {
    if (!music || paused || !sound) return;
    const player = new Audio(music.url);
    player.currentTime = music.startMs / 1000;
    player.loop = true;
    player.play().catch(() => undefined); // a browser that refuses is fine
    return () => {
      player.pause();
      player.src = "";
    };
  }, [music, paused, sound]);

  // A video follows the story it belongs to: it stops while the story is
  // held or the tab is away, and it carries its own sound only when the
  // viewer has asked for it and there is no track playing over it.
  useEffect(() => {
    const player = video.current;
    if (!player) return;
    player.muted = !sound || Boolean(music);
    // A browser that refuses to play leaves the poster up, which is a fine
    // thing to be looking at.
    if (paused) player.pause();
    else player.play().catch(() => undefined);
  }, [music, paused, sound, post.id]);

  // Each story answers the question for itself. Advancing does not carry a
  // choice over: nobody wants the next one to shout because the last one was
  // worth hearing, and nobody wants it silent because the last one was not.
  useEffect(() => {
    setSound(post.music !== null);
  }, [post.id, post.music]);
  const [holding, setHolding] = useState(false);
  const [bare, setBare] = useState(false);
  const [hidden, setHidden] = useState(() => document.hidden);

  const loaded = loadedId === post.id;
  // A video story runs for as long as the video. Cutting one off a fifth of
  // the way through, the way a photo's five seconds would, is worse than
  // having had no video at all.
  const storyMs = post.photo.videoUrl
    ? Math.min(Math.max(post.photo.durationMs ?? STORY_MS, STORY_MS), LONGEST_STORY_MS)
    : STORY_MS;
  const stories = group.stories;
  const current = stories.findIndex((story) => story.id === post.id);
  const { author, mine, likedByMe, likeCount, caption } = post;
  const name = firstName(author.name);
  const stopped = paused || holding || hidden || !present;

  useEffect(() => {
    if (loaded && present) onSeen(post);
    // Counted once, when the story is really on screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, post.id, present]);

  useEffect(() => {
    const onVisibility = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  const finish = useRef(onForward);
  finish.current = onForward;

  // The bar is the timer: it runs on the compositor, pauses exactly where it is,
  // and "the bar filled up" and "time to move on" can never disagree. Web
  // Animations and not CSS, which index.css cuts to nothing under reduced motion:
  // this shows how long is left and moves nothing around, so it has to keep time.
  useEffect(() => {
    const element = bar.current;
    if (!element || !loaded || !present) return;
    const animation = element.animate(
      [{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }],
      { duration: storyMs, easing: "linear", fill: "forwards" },
    );
    animation.onfinish = () => finish.current();
    clock.current = animation;
    return () => {
      animation.onfinish = null;
      animation.cancel();
      clock.current = null;
    };
  }, [loaded, post.id, present, run, storyMs]);

  useEffect(() => {
    if (stopped) clock.current?.pause();
    else clock.current?.play();
  }, [stopped, loaded, post.id, run]);

  useEffect(() => () => window.clearTimeout(hideChrome.current), []);

  const release = () => {
    window.clearTimeout(hideChrome.current);
    setHolding(false);
    setBare(false);
    press.current = null;
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const started = performance.now();
    press.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      at: started,
      axis: null,
      lastY: event.clientY,
      lastAt: started,
      speed: 0,
    };
    setHolding(true);
    hideChrome.current = window.setTimeout(() => setBare(true), HIDE_CHROME_MS);
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const from = press.current;
    if (!from || from.id !== event.pointerId) return;
    const dx = event.clientX - from.x;
    const dy = event.clientY - from.y;
    if (from.axis === null) {
      if (Math.abs(dx) < SWIPE_SLOP && Math.abs(dy) < SWIPE_SLOP) return;
      from.axis = Math.abs(dy) > Math.abs(dx) ? "y" : "x";
    }
    if (from.axis === "y") {
      const moment = performance.now();
      const elapsed = moment - from.lastAt;
      if (elapsed > 0) from.speed = (event.clientY - from.lastY) / elapsed;
      from.lastY = event.clientY;
      from.lastAt = moment;
      dragY.set(Math.max(0, dy));
    } else if (!reduce) {
      dragX.set(dx);
    }
  };

  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const from = press.current;
    if (!from || from.id !== event.pointerId) return;
    const { axis, speed } = from;
    const dx = event.clientX - from.x;
    const dy = event.clientY - from.y;
    const quick = performance.now() - from.at < TAP_MS;
    release();
    if (axis === "y") {
      onEndDrag(Math.max(0, dy), speed);
    } else if (axis === "x") {
      const moved = Math.abs(dx) > SWIPE_PX && onSwipePerson(dx < 0 ? 1 : -1);
      if (!moved) void animate(dragX, 0, SPRING.snap);
    } else if (quick) {
      const box = event.currentTarget.getBoundingClientRect();
      if (event.clientX - box.left < box.width * BACK_ZONE) onBack();
      else onForward();
    }
  };

  const onPointerCancel = () => {
    release();
    void animate(dragX, 0, SPRING.snap);
    void animate(dragY, 0, SPRING.snap);
  };

  return (
    <motion.div
      ref={page}
      custom={direction}
      variants={{
        enter: (towards: number) =>
          reduce ? { opacity: 0 } : { x: towards * (window.innerWidth || 1) },
        center: { x: 0, opacity: 1 },
        leave: (towards: number) =>
          reduce ? { opacity: 0 } : { x: -towards * (window.innerWidth || 1) },
      }}
      initial="enter"
      animate="center"
      exit="leave"
      transition={{ duration: OPEN_S, ease: EASE_OUT_QUINT }}
      style={{ x: dragX }}
      aria-hidden={present ? undefined : true}
      className={cn("absolute inset-0 select-none text-white", !present && "pointer-events-none")}
    >
      {/* Portrait photos rarely fill a phone: a soft copy of itself behind the
          photo takes up the rest. Static, so the blur only costs once. */}
      <img
        src={post.photo.thumbnailUrl || post.photo.url}
        alt=""
        aria-hidden
        draggable={false}
        className="absolute inset-0 h-full w-full scale-110 object-cover opacity-50 blur-2xl"
      />
      {post.photo.videoUrl ? (
        /* Whole, not cropped, like the still it replaces. It plays by itself
           because opening a story is the tap that asked for it. */
        <video
          key={post.id}
          ref={video}
          src={post.photo.videoUrl}
          poster={post.photo.url}
          autoPlay
          muted
          loop
          playsInline
          onLoadedData={() => setLoadedId(post.id)}
          onError={() => setLoadedId(post.id)}
          aria-label={
            caption ? `${firstName(author.name)}: ${caption}` : `Video from ${firstName(author.name)}`
          }
          className="absolute inset-0 h-full w-full object-contain"
        />
      ) : (
        <SafeImage
          key={post.id}
          src={post.photo.url}
          alt={caption ? `${firstName(author.name)}: ${caption}` : `Photo from ${firstName(author.name)}`}
          draggable={false}
          onLoad={() => setLoadedId(post.id)}
          onError={() => setLoadedId(post.id)}
          className="absolute inset-0 h-full w-full object-contain"
        />
      )}
      {!loaded && (
        <span className="absolute inset-0 flex items-center justify-center" role="status" aria-label="Loading">
          <Loader2 className="h-7 w-7 animate-spin text-white/80" aria-hidden />
        </span>
      )}

      {/* The whole photo is the control: press it, tap it, drag it. */}
      <div
        data-testid="story-stage"
        className="absolute inset-0 touch-none"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
      />

      <div
        className={cn(
          "pointer-events-none absolute inset-0 flex flex-col justify-between transition-opacity duration-150",
          bare && "opacity-0",
        )}
      >
        <header className="bg-linear-to-b from-black/60 to-transparent px-3 pb-10 pt-[max(0.625rem,env(safe-area-inset-top))]">
          <div className="flex gap-1" aria-hidden>
            {stories.map((story, index) => (
              <span
                key={story.id}
                data-testid="story-bar"
                className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/35"
              >
                <span
                  ref={index === current ? bar : undefined}
                  className="block h-full origin-left rounded-full bg-white"
                  style={{ transform: index < current ? "scaleX(1)" : "scaleX(0)" }}
                />
              </span>
            ))}
          </div>
          <div className="mt-2.5 flex items-center gap-2.5">
            <Avatar person={author} className="h-9 w-9 text-sm" />
            <span className="min-w-0 flex-1 truncate text-sm font-semibold drop-shadow-sm">
              {mine ? "Your story" : author.name}
              <span className="ml-2 font-normal text-white/75">
                {formatTimeAgo(post.createdAt, now)}
              </span>
            </span>
            {/* Whatever this story makes noise with — the author's track, or a
                video's own sound — this is the one control for it. A story
                that starts playing music nobody can stop is worse than one
                that never played any. */}
            {(post.photo.videoUrl || music) && (
              <button
                type="button"
                onClick={() => setSound((on) => !on)}
                aria-label={sound ? "Turn sound off" : "Turn sound on"}
                className="pointer-events-auto flex h-11 w-11 shrink-0 items-center justify-center rounded-full tap"
              >
                {sound ? (
                  <Volume2 className="h-5 w-5" aria-hidden />
                ) : (
                  <VolumeX className="h-5 w-5" aria-hidden />
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => onMore(post)}
              aria-label={mine ? "Options for your post" : `Options for ${name}'s post`}
              className="pointer-events-auto flex h-11 w-11 shrink-0 items-center justify-center rounded-full tap"
            >
              <MoreHorizontal className="h-5 w-5" aria-hidden />
            </button>
            <button
              ref={closeButton}
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="pointer-events-auto -mr-1.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full tap"
            >
              <X className="h-6 w-6" aria-hidden />
            </button>
          </div>
        </header>

        <footer className="bg-linear-to-t from-black/70 to-transparent px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-12">
          {post.music && (
            <p className="mb-2 flex items-center gap-1.5 text-[0.78rem] text-white/85">
              <Music className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span className="truncate">
                {post.music.title} · {post.music.artist}
              </span>
            </p>
          )}
          {caption && (
            <p className="wrap-break-word text-[0.92rem] leading-snug drop-shadow-sm">{caption}</p>
          )}
          {mine ? (
            <div className="mt-2 flex items-center justify-between gap-3">
              <p className="flex items-center gap-1.5 text-[0.8rem] text-white/85">
                <Heart className="h-4 w-4 fill-white" aria-hidden />
                <span>
                  {likeCount ?? 0} {likeCount === 1 ? "like" : "likes"} · only you see this
                </span>
              </p>
              <button
                type="button"
                onClick={() => onWhoWatched(post)}
                className="pointer-events-auto flex min-h-10 shrink-0 items-center gap-1.5 rounded-full bg-white/15 px-3.5 text-[0.78rem] font-semibold tap"
              >
                <Eye className="h-4 w-4" aria-hidden />
                Who watched
              </button>
            </div>
          ) : (
            <div className="mt-2.5 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => onLike(post, !likedByMe)}
                aria-pressed={likedByMe}
                aria-label={likedByMe ? "Liked" : "Like"}
                className="pointer-events-auto -ml-2 flex h-11 w-11 items-center justify-center rounded-full tap"
              >
                <Heart
                  className={cn("h-6 w-6 transition-colors", likedByMe && "fill-primary text-primary")}
                  aria-hidden
                />
              </button>
              <div className="flex items-center gap-2">
                {/* The same way back a post offers: a face recognised here is
                    often one the deck has already gone past. */}
                <button
                  type="button"
                  onClick={() => onSeeAgain(post)}
                  aria-label={`See ${name} in Discover`}
                  className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full tap"
                >
                  <Sparkles className="h-5 w-5" aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={() => onPlay(post)}
                  disabled={inviting}
                  className="pointer-events-auto flex min-h-11 items-center gap-1.5 rounded-full bg-white px-4 text-[0.8rem] font-semibold text-black transition-opacity disabled:opacity-50 tap"
                >
                  <Gamepad2 className="h-4 w-4" aria-hidden />
                  {inviting ? "Asking…" : `Play with ${name}`}
                </button>
              </div>
            </div>
          )}
        </footer>
      </div>
    </motion.div>
  );
}
