import { AnimatePresence, motion } from "framer-motion";
import { Feather, PenLine } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { ComposerSheet } from "@/components/confessions/ComposerSheet";
import { ConfessionActionsSheet } from "@/components/confessions/ConfessionActionsSheet";
import { ConfessionCard } from "@/components/confessions/ConfessionCard";
import { EmptyState, Skeleton } from "@/components/ui/Feedback";
import { useToast } from "@/components/ui/use-toast";
import { COLLEGE_NAME } from "@/config/campus";
import { useConfessions } from "@/hooks/useConfessions";
import { SPRING } from "@/lib/motion";
import type { ConfessionSort } from "@/lib/confessions";
import { cn } from "@/lib/utils";
import { useApp } from "@/state/useApp";
import type { Confession } from "@/types";

const SORTS: readonly { value: ConfessionSort; label: string }[] = [
  { value: "latest", label: "Latest" },
  { value: "loved", label: "Most loved" },
  { value: "mine", label: "Yours" },
];

/** How often the "3h ago" times refresh while the page is open. */
const CLOCK_MS = 60_000;
/** The wall's entrance: seconds between cards, and the last card that waits. */
const CASCADE_S = 0.045;
const CASCADE_MAX = 7;

/**
 * The campus confessions wall. Everyone posts under their handle and never
 * their name; posts can be loved, reported, or deleted by whoever wrote them.
 */
export default function Confessions() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { currentUser } = useApp();
  const [sort, setSort] = useState<ConfessionSort>("latest");
  const { items, loading, problem, retry, post, toggleLove, remove, report } =
    useConfessions(sort);
  const [composing, setComposing] = useState(false);
  const [acting, setActing] = useState<Confession | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const username = currentUser?.username ?? "";

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), CLOCK_MS);
    return () => window.clearInterval(timer);
  }, []);

  // The wall arrives in the order the server chose for this tab: ranking one
  // page by loves here would only rank the posts that page happened to hold.
  const shown = items ?? [];

  const openMore = useCallback((confession: Confession) => setActing(confession), []);

  return (
    <div className="px-4 pt-[max(1.5rem,env(safe-area-inset-top))]">
      <h1 className="font-display text-[1.75rem] leading-none">Confessions</h1>
      <p className="mt-1.5 text-xs text-muted-foreground">
        {COLLEGE_NAME} · usernames only, never names.
      </p>

      {/* The way in: who you'll be posting as, before you write a word. */}
      <motion.button
        type="button"
        onClick={() => (username ? setComposing(true) : navigate(ROUTES.editProfile))}
        whileTap={{ scale: 0.98 }}
        className="duo-card-surface mt-5 flex w-full items-center gap-3 rounded-[1.4rem] p-4 text-left ring-1 ring-primary/10 transition-[box-shadow] hover:ring-primary/25"
      >
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
          <Feather className="h-5 w-5" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-display text-[1.1rem] leading-tight">
            {username ? "Something you've never said out loud?" : "Pick a username to post"}
          </span>
          <span className="mt-0.5 block text-xs text-muted-foreground">
            {username ? (
              <>
                As <span className="font-semibold text-foreground/80">@{username}</span>. Your name
                stays hidden.
              </>
            ) : (
              "Confessions show your username, never your name."
            )}
          </span>
        </span>
        <PenLine className="h-4 w-4 shrink-0 text-primary-ink" aria-hidden />
      </motion.button>

      <div className="mt-5 flex gap-2" role="group" aria-label="Show">
        {SORTS.map((option) => {
          const active = sort === option.value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={active}
              onClick={() => setSort(option.value)}
              className={cn(
                "min-h-9 rounded-full px-3.5 text-[0.82rem] font-medium transition-colors duration-200",
                active
                  ? "bg-foreground text-background"
                  : "text-foreground/70 ring-1 ring-border hover:text-foreground",
              )}
            >
              {option.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="mt-4 space-y-3" role="status" aria-label="Loading confessions">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-36 w-full rounded-[1.4rem]" />
          ))}
        </div>
      ) : problem !== null ? (
        /* The wall is the college's, so it can be out of reach. Saying so beats
           an empty wall that reads as "nobody has posted". */
        <div className="mt-10 rounded-2xl bg-card p-5 text-center ring-1 ring-border" role="alert">
          <p className="text-sm">{problem}</p>
          <button
            type="button"
            onClick={retry}
            className="mt-4 rounded-xl bg-card px-4 py-2 text-sm font-medium ring-1 ring-border transition hover:bg-background tap"
          >
            Try again
          </button>
        </div>
      ) : shown.length === 0 ? (
        <div className="mt-10">
          <EmptyState
            icon={Feather}
            title={sort === "mine" ? "Nothing from you yet." : "It's quiet in here."}
            body={
              sort === "mine"
                ? "When you post, it shows here — under your username, not your name."
                : "Be the first to say something."
            }
          />
        </div>
      ) : (
        <ul className="mt-4 space-y-3">
          {/* The wall cascades in; a new post drops in at the top; a deleted or
              reported one folds away. */}
          <AnimatePresence>
            {shown.map((confession, i) => (
              <motion.li
                key={confession.id}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.18 } }}
                transition={{ ...SPRING.soft, delay: Math.min(i, CASCADE_MAX) * CASCADE_S }}
              >
                <ConfessionCard
                  confession={confession}
                  now={now}
                  onLove={toggleLove}
                  onMore={openMore}
                />
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
      <div className="h-4" />

      <ComposerSheet
        open={composing}
        onClose={() => setComposing(false)}
        onPost={async (text) => {
          await post(text);
          setSort("latest");
          toast({ title: "Posted", description: "It's on the wall, anonymously." });
        }}
      />
      <ConfessionActionsSheet
        confession={acting}
        onClose={() => setActing(null)}
        onDelete={(confession) => {
          remove(confession.id);
          setActing(null);
          toast({ title: "Deleted" });
        }}
        onReport={(confession, reason) => {
          report(confession.id, reason);
          setActing(null);
          toast({ title: "Thanks for telling us", description: "You won't see that one again." });
        }}
      />
    </div>
  );
}
