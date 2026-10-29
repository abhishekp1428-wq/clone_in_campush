import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Images, Loader2, Plus } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Avatar } from "@/components/campus/Avatar";
import { PostActionsSheet } from "@/components/campus/PostActionsSheet";
import { PostCard } from "@/components/campus/PostCard";
import { PostComposer } from "@/components/campus/PostComposer";
import { EmptyState, PageError, Skeleton } from "@/components/ui/Feedback";
import { useToast } from "@/components/ui/use-toast";
import { COLLEGE_NAME } from "@/config/campus";
import { useCampusFeed } from "@/hooks/useCampusFeed";
import { firstName, postersOf } from "@/lib/campus";
import { SPRING } from "@/lib/motion";
import { campusService, type CampusPost } from "@/services";
import { describeError } from "@/services/api";
import { outgoingInvite, useOutgoingInvite } from "@/state/campusInvites";

/** How often the "22h left" labels refresh while the page is open. */
const CLOCK_MS = 60_000;
const CASCADE_S = 0.05;
const CASCADE_MAX = 5;

/**
 * Campus: photo posts from everyone at the college, each for a day. Like one
 * (double tap the photo), report one, or ask whoever posted it to a quick game
 * of This or That. The game is played live and never saved.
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
        toast({
          title: `Couldn't ask ${firstName(post.author.name)}`,
          description: describeError(error),
        });
      } finally {
        setInviting(null);
      }
    },
    [toast],
  );

  const shown = posts ?? [];
  const posters = postersOf(shown);

  const scrollTo = (post: CampusPost) =>
    document
      .getElementById(`post-${post.id}`)
      ?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });

  return (
    <div className="px-4 pt-[max(1.5rem,env(safe-area-inset-top))]">
      {/* The subtitle sits under both, not beside the button: at 375px it wraps
          to two lines and the second one ends up tucked under the button. */}
      <header className="flex items-center justify-between gap-3">
        <h1 className="min-w-0 font-display text-[1.75rem] leading-none">Campus</h1>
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
      </header>
      <p className="mt-1.5 text-xs text-muted-foreground">
        {COLLEGE_NAME} · posts disappear after a day
      </p>

      {/* Dragged with a finger; `no-scrollbar` keeps the native bar out of the
          way, as every other horizontal strip in the app does. */}
      {posters.length > 0 && (
        <nav
          aria-label="Who posted today"
          className="no-scrollbar -mx-4 mt-5 overflow-x-auto px-4 pb-1"
        >
          <ul className="flex gap-3.5">
            {posters.map((post, index) => (
              <motion.li
                key={post.author.publicId}
                initial={reduce ? false : { opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ ...SPRING.soft, delay: Math.min(index, 8) * 0.04 }}
              >
                <button
                  type="button"
                  onClick={() => scrollTo(post)}
                  className="flex w-16 flex-col items-center gap-1.5 tap"
                >
                  <span className="rounded-full bg-gradient-to-tr from-primary via-plum to-gold p-[2.5px]">
                    <span className="block rounded-full bg-background p-[2px]">
                      <Avatar person={post.author} className="h-14 w-14 text-lg" />
                    </span>
                  </span>
                  <span className="w-full truncate text-center text-[0.68rem] text-muted-foreground">
                    {post.mine ? "You" : firstName(post.author.name)}
                  </span>
                </button>
              </motion.li>
            ))}
          </ul>
        </nav>
      )}

      {posts === null && problem === null ? (
        <div className="mt-5 space-y-4" role="status" aria-label="Loading the feed">
          {[0, 1].map((i) => (
            <div key={i} className="overflow-hidden rounded-[1.6rem] ring-1 ring-border">
              <div className="flex items-center gap-3 p-3.5">
                <Skeleton className="h-10 w-10 rounded-full" />
                <Skeleton className="h-3.5 w-32" />
              </div>
              <Skeleton className="aspect-[4/5] w-full rounded-none" />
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
                id={`post-${post.id}`}
                className="scroll-mt-4"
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
                  onMore={setActing}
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

      <PostComposer
        open={composing}
        onClose={() => setComposing(false)}
        onPosted={(post) => {
          added(post);
          window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
          toast({ title: "Posted", description: "Everyone on campus can see it for 24 hours." });
        }}
      />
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
