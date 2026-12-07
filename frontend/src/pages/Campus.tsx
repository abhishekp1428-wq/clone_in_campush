import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Images, Loader2, Music as MusicIcon, Plus } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Avatar } from "@/components/campus/Avatar";
import { backToGame } from "@/components/campus/backToGame";
import { PostActionsSheet } from "@/components/campus/PostActionsSheet";
import { PostCard } from "@/components/campus/PostCard";
import { PhotoViewer } from "@/components/campus/PhotoViewer";
import { PostComposer } from "@/components/campus/PostComposer";
import { StoryViewer } from "@/components/campus/StoryViewer";
import { WhoWatched } from "@/components/campus/WhoWatched";
import { EmptyState, PageError, Skeleton } from "@/components/ui/Feedback";
import { useToast } from "@/components/ui/use-toast";
import { useCampusFeed } from "@/hooks/useCampusFeed";
import { useSeenStories } from "@/hooks/useSeenStories";
import { firstName, storyGroups, type StoryGroup } from "@/lib/campus";
import { cn } from "@/lib/utils";
import { SPRING } from "@/lib/motion";
import { ROUTES } from "@/app/routes";
import { ToastAction } from "@/components/ui/toast";
import { campusService, discoveryService, type CampusPost } from "@/services";
import type { ProfileId } from "@/types";
import { describeError } from "@/services/api";
import { outgoingInvite, useOutgoingInvite } from "@/state/campusInvites";
import { useSignedInUser } from "@/state/useApp";

/** How often the "22h left" labels refresh while the page is open. */
const CLOCK_MS = 60_000;
const CASCADE_S = 0.05;
const CASCADE_MAX = 5;

/**
 * Campus: photo posts from everyone at the college, each for a day. Like one
 * (double tap the photo), report one, or ask whoever posted it to a quick game
 * of This or That. The game is played live and never saved. The circles at the
 * top play the same posts as stories, one person after another.
 */
export default function Campus() {
  const { toast } = useToast();
  const reduce = useReducedMotion();
  const fail = useCallback(
    (message: string) => toast({ title: "That didn't go through", description: message }),
    [toast],
  );
  const { posts, problem, retry, hasMore, loadingMore, loadMore, added, setLiked, remove, report } =
    useCampusFeed(fail);
  const [composing, setComposing] = useState(false);
  const [acting, setActing] = useState<CampusPost | null>(null);
  const [inviting, setInviting] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const waiting = useOutgoingInvite();
  const sentinel = useRef<HTMLDivElement>(null);
  const user = useSignedInUser();
  const { seen, markSeen, settle } = useSeenStories(user.id);
  const navigate = useNavigate();
  const location = useLocation();
  const storyOrigin = useRef<DOMRect | null>(null);
  const [watchers, setWatchers] = useState<string | null>(null);
  // Posts already counted on the server. A story fires onSeen again every
  // time it comes back on screen, and scrubbing through ten of them twice
  // should not be twenty requests. Dropped again on failure, so a lost one
  // is retried the next time the story is watched.
  const counted = useRef(new Set<string>());
  // An open story or full photo is a history entry, so the phone's Back button
  // closes it instead of leaving Campus.
  const overlay = location.state as { story?: string; photo?: string } | null;
  const watching = overlay?.story ?? null;
  const viewing = posts?.find((post) => post.id === overlay?.photo) ?? null;
  // Closing steps back through history, so a second tap on Close while the first
  // is still animating away would step right out of Campus.
  const overlayOpen = useRef(false);
  overlayOpen.current = watching !== null || viewing !== null;

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), CLOCK_MS);
    return () => window.clearInterval(timer);
  }, []);

  // More posts as the end of the feed comes into view.
  useEffect(() => {
    const node = sentinel.current;
    if (!node || !hasMore) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) void loadMore();
      },
      { rootMargin: "600px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, loadMore, posts]);

  // Discover is the only way to reach anyone, there is no search, and a pass
  // is final. Recognising a face here is the one chance a student gets to take
  // one back, so this says plainly what happened and offers the way there.
  const seeAgain = useCallback(
    async (post: CampusPost) => {
      const who = firstName(post.author.name);
      try {
        await discoveryService.seeAgain(post.author.publicId as ProfileId);
        toast({
          title: `${who} is next in Discover`,
          description: "Their card is waiting at the front of your deck.",
          action: (
            <ToastAction altText="Open Discover" onClick={() => navigate(ROUTES.discover)}>
              Open
            </ToastAction>
          ),
        });
      } catch (error) {
        toast({ title: `Couldn't do that`, description: describeError(error) });
      }
    },
    [navigate, toast],
  );

  const play = useCallback(
    async (post: CampusPost) => {
      if (outgoingInvite.get()) {
        toast({ title: "One invite at a time", description: "Wait for an answer first." });
        return;
      }
      setInviting(post.id);
      try {
        outgoingInvite.set(await campusService.invite(post.id));
      } catch (error) {
        if (await backToGame(error, navigate)) return;
        toast({
          title: `Couldn't ask ${firstName(post.author.name)}`,
          description: describeError(error),
        });
      } finally {
        setInviting(null);
      }
    },
    [navigate, toast],
  );

  const shown = posts ?? [];
  const groups = useMemo(() => storyGroups(posts ?? [], seen), [posts, seen]);
  // Theirs are the tray; mine is the tile that is always there, whether or not
  // anything has been posted today.
  const mine = groups.find((group) => group.mine) ?? null;
  const others = useMemo(() => groups.filter((group) => !group.mine), [groups]);
  const me = mine?.author ?? null;

  // The row catches up with what was watched once the story is closed.
  useEffect(() => {
    if (watching === null) settle();
  }, [settle, watching]);

  const watch = (group: StoryGroup, event: MouseEvent<HTMLButtonElement>) => {
    storyOrigin.current = event.currentTarget.getBoundingClientRect();
    navigate(location.pathname, { state: { story: group.author.publicId } });
  };
  const stopWatching = useCallback(() => {
    if (!overlayOpen.current) return;
    overlayOpen.current = false;
    navigate(-1);
  }, [navigate]);
  const view = useCallback(
    (post: CampusPost) => navigate(location.pathname, { state: { photo: post.id } }),
    [location.pathname, navigate],
  );

  return (
    <div className="px-4 pt-[max(1.5rem,calc(env(safe-area-inset-top)+0.75rem))]">
      {/* The subtitle sits under both, not beside the button: at 375px it wraps
          to two lines and the second one ends up tucked under the button. */}
      {/* At large text "Campus" and New post don't fit one line: the button drops
          under the title rather than the title breaking mid-word. */}
      <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h1 className="min-w-0 font-display text-[1.75rem] leading-none">Campus</h1>
        <div className="flex shrink-0 items-center gap-2">
          <Link
            to={ROUTES.music}
            aria-label="Open Music & Listen Together"
            className="flex h-12 shrink-0 items-center gap-1.5 rounded-full border border-border/80 bg-card px-3.5 text-sm font-semibold text-foreground tap"
          >
            <MusicIcon className="h-4 w-4 text-primary" aria-hidden />
            <span>Music</span>
          </Link>
          {/* The way in to posting: always in the same place, always a plus. */}
          <button
            type="button"
            onClick={() => setComposing(true)}
            aria-label="New post"
            title="New post"
            className="flex h-12 shrink-0 items-center gap-1.5 rounded-full bg-primary pl-3.5 pr-4 text-sm font-semibold text-primary-foreground shadow-[0_10px_24px_-10px_hsl(var(--primary)/0.8)] tap"
          >
            <Plus className="h-5 w-5" strokeWidth={2.5} aria-hidden />
            <span>New post</span>
          </button>
        </div>
      </header>
      <p className="mt-1.5 text-xs text-muted-foreground">
        {user.college.name} · posts disappear after a day
      </p>

      {/* Dragged with a finger; `no-scrollbar` keeps the native bar out of the
          way, as every other horizontal strip in the app does. */}
      {/* Your story is always first, with or without anything in it: the way
          to add one should be where the stories are, not only behind the
          button at the top. Everyone else follows, unwatched first. */}
      <nav
        aria-label="Who posted today"
        className="no-scrollbar -mx-4 mt-5 overflow-x-auto px-4 pb-1"
      >
        <ul className="flex gap-3.5">
          <li>
            <div className="relative w-16">
              <button
                type="button"
                onClick={(event) => (mine ? watch(mine, event) : setComposing(true))}
                aria-label={mine ? "Your story" : "Add to your story"}
                className="flex w-16 flex-col items-center gap-1.5 tap"
              >
                <span
                  className={cn(
                    "rounded-full p-[2.5px]",
                    mine?.unseen ? "bg-primary" : "bg-border",
                  )}
                >
                  <span className="block rounded-full bg-background p-[2px]">
                    {me ? (
                      <Avatar person={me} className="h-14 w-14 text-lg" />
                    ) : (
                      <span className="block h-14 w-14 rounded-full bg-muted" />
                    )}
                  </span>
                </span>
                <span className="w-full truncate text-center text-[0.75rem] text-muted-foreground">
                  Your story
                </span>
              </button>
              <button
                type="button"
                onClick={() => setComposing(true)}
                aria-label="Add to your story"
                className="absolute right-0 top-[2.6rem] flex h-[1.4rem] w-[1.4rem] items-center justify-center rounded-full bg-primary text-primary-foreground ring-2 ring-background"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={3} aria-hidden />
              </button>
            </div>
          </li>
          {others.map((group, index) => (
              <motion.li
                key={group.author.publicId}
                initial={reduce ? false : { opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ ...SPRING.soft, delay: Math.min(index, 8) * 0.04 }}
              >
                <button
                  type="button"
                  onClick={(event) => watch(group, event)}
                  aria-label={`${group.mine ? "Your" : `${firstName(group.author.name)}'s`} story${group.unseen ? "" : ", seen"}`}
                  className="flex w-16 flex-col items-center gap-1.5 tap"
                >
                  {/* Lit until everything they posted has been watched. */}
                  <span
                    className={cn(
                      "rounded-full p-[2.5px]",
                      group.unseen
                        ? "bg-primary"
                        : "bg-border",
                    )}
                  >
                    <span className="block rounded-full bg-background p-[2px]">
                      <Avatar person={group.author} className="h-14 w-14 text-lg" />
                    </span>
                  </span>
                  <span className="w-full truncate text-center text-[0.75rem] text-muted-foreground">
                    {group.mine ? "You" : firstName(group.author.name)}
                  </span>
                </button>
            </motion.li>
          ))}
        </ul>
      </nav>

      {posts === null && problem === null ? (
        <div className="mt-5 space-y-4" role="status" aria-label="Loading the feed">
          {[0, 1].map((i) => (
            <div key={i} className="overflow-hidden rounded-[1.6rem] ring-1 ring-border">
              <div className="flex items-center gap-3 p-3.5">
                <Skeleton className="h-10 w-10 rounded-full" />
                <Skeleton className="h-3.5 w-32" />
              </div>
              <Skeleton className="aspect-4/5 w-full rounded-none" />
            </div>
          ))}
        </div>
      ) : problem !== null ? (
        <PageError message={problem} onRetry={retry} className="mt-8" />
      ) : shown.length === 0 ? (
        <div className="mt-8">
          <EmptyState
            icon={Images}
            title="Nobody's posted today."
            body="Share a photo from around campus. It stays up for a day, then it's gone."
            action={
              <button
                type="button"
                onClick={() => setComposing(true)}
                className="flex min-h-11 items-center gap-1.5 rounded-full bg-foreground px-5 text-sm font-semibold text-background tap"
              >
                <Plus className="h-4 w-4" aria-hidden /> New post
              </button>
            }
          />
        </div>
      ) : (
        <ul className="mt-5 space-y-5">
          <AnimatePresence initial={false}>
            {shown.map((post, i) => (
              <motion.li
                key={post.id}
                layout={reduce ? false : "position"}
                initial={reduce ? false : { opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.18 } }}
                transition={{ ...SPRING.soft, delay: Math.min(i, CASCADE_MAX) * CASCADE_S }}
              >
                <PostCard
                  post={post}
                  now={now}
                  onLike={setLiked}
                  onPlay={(target) => void play(target)}
                  onSeeAgain={(target) => void seeAgain(target)}
                  onMore={setActing}
                  onView={view}
                  inviting={inviting === post.id || waiting?.to.publicId === post.author.publicId}
                />
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}

      <div ref={sentinel} className="flex h-16 items-center justify-center">
        {loadingMore && (
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Loading more" />
        )}
        {!hasMore && shown.length > 3 && (
          <p className="text-xs text-muted-foreground">That's everything from today.</p>
        )}
      </div>

      <AnimatePresence>
        {watching !== null && posts !== null && (
          <StoryViewer
            groups={groups}
            startWith={watching}
            now={now}
            origin={storyOrigin.current}
            paused={acting !== null}
            inviting={inviting !== null}
            onClose={stopWatching}
            onSeen={(post) => {
              markSeen(post);
              // The author is the only person ever told; the viewer is not.
              // A failure here costs a count, never the story.
              if (post.mine || counted.current.has(post.id)) return;
              counted.current.add(post.id);
              void campusService
                .markWatched(post.id)
                .catch(() => counted.current.delete(post.id));
            }}
            onLike={setLiked}
            onSeeAgain={(post) => void seeAgain(post)}
            onWhoWatched={(post) => setWatchers(post.id)}
            onPlay={(post) => {
              stopWatching();
              void play(post);
            }}
            onMore={setActing}
            onNearEnd={() => void loadMore()}
          />
        )}
        {viewing !== null && <PhotoViewer key="photo" post={viewing} onClose={stopWatching} />}
      </AnimatePresence>

      <PostComposer
        open={composing}
        onClose={() => setComposing(false)}
        onPosted={(post) => {
          added(post);
          window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
          toast({ title: "Posted", description: "Everyone on campus can see it for 24 hours." });
        }}
      />
      <WhoWatched postId={watchers} onClose={() => setWatchers(null)} />

      <PostActionsSheet
        post={acting}
        onClose={() => setActing(null)}
        onDelete={(post) => {
          remove(post);
          setActing(null);
          toast({ title: "Deleted" });
        }}
        onReport={(post, reason) => {
          report(post, reason);
          setActing(null);
          toast({ title: "Thanks for telling us", description: "You won't see their posts again." });
        }}
      />
    </div>
  );
}
