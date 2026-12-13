import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, ChevronDown, Heart } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { duoPath, ROUTES } from "@/app/routes";
import { LikesSheet, type LikesSheetMode } from "@/components/discovery/LikesSheet";
import { LikesYouRail } from "@/components/discovery/LikesYouRail";
import { MatchMoment } from "@/components/discovery/MatchMoment";
import { ProfileDetail } from "@/components/discovery/ProfileDetail";
import { DuoAvatars } from "@/components/duo/DuoAvatars";
import { Verified } from "@/components/ui/Bits";
import { DeletedAccountRow } from "@/components/duo/DeletedAccountRow";
import { EmptyState, Skeleton } from "@/components/ui/Feedback";
import { Photo } from "@/components/ui/Photo";
import { useToast } from "@/components/ui/use-toast";
import { useOverlayParam } from "@/hooks/useOverlayParam";
import { useLikesReceived } from "@/hooks/useLikesReceived";
import { useViewedCard } from "@/hooks/useViewedCard";
import { formatListTime, formatShortDate } from "@/lib/date";
import {
  activeDuoWith,
  duoAttention,
  duoSummary,
  lastActivityTitle,
  lastMessageOf,
  matchSections,
} from "@/lib/duo";
import { deriveSharedSignals } from "@/lib/sharedContext";
import { cn } from "@/lib/utils";
import { discoveryService, profileCache, type DiscoveryCard } from "@/services";
import { describeError } from "@/services/api";
import { useApp } from "@/state/useApp";
import type { DiscoveryProfile, Duo } from "@/types";

/** A Duo with its partner's profile (Duos whose profile is gone are skipped). */
interface DuoItem {
  duo: Duo;
  profile: DiscoveryProfile;
}

function withProfiles(duos: readonly Duo[], gone: ReadonlySet<string>): DuoItem[] {
  return duos.flatMap((duo) => {
    // Shown on their own, as a deleted account, whatever this device remembers of them.
    if (gone.has(duo.id)) return [];
    const profile = profileCache.get(duo.profileId);
    return profile ? [{ duo, profile }] : [];
  });
}

export default function Matches() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const {
    duos,
    currentUser,
    likeQuota,
    flags,
    setFlag,
    likeProfile,
    refreshMatches,
    blockProfile,
    clock,
    deletedPartnerDuos,
  } = useApp();
  const likes = useLikesReceived();
  const loading = likes.status === "loading";
  const [pastOpen, setPastOpen] = useState(false);
  const [viewId, openView, closeView] = useOverlayParam("view");
  const [match, setMatch] = useState<DiscoveryCard | null>(null);
  const [likesSheet, setLikesSheet] = useState<LikesSheetMode | null>(null);
  // Someone may have liked the student back elsewhere: the server's matches are the truth.
  useEffect(() => {
    refreshMatches().catch(() => undefined);
  }, [refreshMatches]);

  const likesYouCards = likes.cards;
  const likesYou = useMemo(() => likesYouCards.map((card) => card.profile), [likesYouCards]);

  const sections = useMemo(() => {
    const raw = matchSections(duos);
    const gone = deletedPartnerDuos;
    return {
      newMatches: withProfiles(raw.newMatches, gone),
      activeDuos: withProfiles(raw.activeDuos, gone),
      conversations: withProfiles(raw.conversations, gone),
      past: withProfiles(raw.past, gone),
      deleted: duos.filter((duo) => duo.status === "active" && gone.has(duo.id)),
    };
  }, [duos, deletedPartnerDuos]);

  // Reported or blocked from their profile: not looked up again while it closes.
  const [gone, setGone] = useState<ReadonlySet<string>>(() => new Set());
  const viewable = viewId && !gone.has(viewId) ? viewId : null;
  const viewedCard = useViewedCard(viewable, likesYouCards);
  const viewed = viewedCard.card?.profile ?? null;
  // Someone who likes you and is still waiting gets Pass / Like; past matches are read-only.
  const viewedDecided = !viewedCard.actionable;
  const open = (duo: Duo) => navigate(duoPath(duo.id));
  const total = duos.length;

  // Liking someone back from here is a match straight away: they already said
  // yes. It never costs a swap, so it works with none left.
  const likeBack = (profile: DiscoveryProfile) => {
    closeView();
    const card = likesYouCards.find((c) => c.profile.id === profile.id) ?? viewedCard.card;
    likes.remove(profile.id);
    likeProfile(profile).then(
      (outcome) => {
        if (outcome === "matched") {
          if (card) setMatch(card);
          setFlag("firstMatchSeen");
        } else if (outcome === "noLikes") {
          likes.retry(); // nothing was saved: they're still waiting
          setLikesSheet("blocked");
        }
      },
      (error: unknown) => {
        likes.retry();
        toast({ title: "Couldn't send that like", description: describeError(error) });
      },
    );
  };

  return (
    <div className="px-4 pt-[max(1.5rem,calc(env(safe-area-inset-top)+0.75rem))]">
      <h1 className="font-display text-[1.75rem] leading-none">Matches</h1>
      <p className="mt-1.5 text-xs text-muted-foreground">People you've connected with.</p>

      {!loading && (
        <LikesYouRail
          profiles={likesYou}
          hidden={likes.hidden}
          onOpen={(profile) => openView(profile.id)}
          onSeeAll={() => navigate(ROUTES.plan)}
        />
      )}
      {likes.status === "error" && (
        <p className="mt-6 text-xs text-muted-foreground" role="alert">
          Couldn't load who likes you.{" "}
          <button
            type="button"
            onClick={likes.retry}
            className="font-semibold text-foreground underline underline-offset-2"
          >
            Try again
          </button>
        </p>
      )}

      {loading ? (
        <MatchesSkeleton />
      ) : total === 0 ? (
        <div className={likesYou.length > 0 ? "mt-8" : "mt-10"}>
          <EmptyState
            icon={Heart}
            title="No matches yet."
            body={
              likesYou.length > 0
                ? "Like someone above back and you'll meet here, with a Duo to do something together."
                : "When you and someone both like each other, you'll meet here, with a Duo to do something together."
            }
            action={
              <button
                type="button"
                onClick={() => navigate(ROUTES.discover)}
                className="min-h-11 rounded-full bg-foreground px-5 text-sm font-semibold text-background tap"
              >
                Start discovering
              </button>
            }
          />
        </div>
      ) : (
        <>
          {sections.newMatches.length > 0 && (
            <Section title="New matches" count={sections.newMatches.length}>
              <ul className="no-scrollbar -mx-4 flex gap-3 overflow-x-auto px-4 pb-2">
                {sections.newMatches.map((item, i) => (
                  <motion.li
                    key={item.duo.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.05 }}
                    className="shrink-0"
                  >
                    <NewMatchCard
                      item={item}
                      insight={topSentence(currentUser, item.profile)}
                      now={clock}
                      onOpen={open}
                    />
                  </motion.li>
                ))}
              </ul>
            </Section>
          )}

          {sections.activeDuos.length > 0 && (
            <Section title="Active Duos" count={sections.activeDuos.length}>
              <ul className="space-y-2.5">
                {sections.activeDuos.map((item) => (
                  <li key={item.duo.id}>
                    <ActiveDuoCard
                      item={item}
                      viewerPhoto={currentUser?.thumbnails[0]}
                      now={clock}
                      onOpen={open}
                    />
                  </li>
                ))}
              </ul>
            </Section>
          )}

          {sections.conversations.length > 0 && (
            <Section title="Conversations" count={sections.conversations.length}>
              <ul className="-mx-2">
                {sections.conversations.map((item) => (
                  <li key={item.duo.id}>
                    <ConversationRow item={item} now={clock} onOpen={open} />
                  </li>
                ))}
              </ul>
            </Section>
          )}

          {sections.deleted.length > 0 && (
            <Section title="Deleted accounts" count={sections.deleted.length}>
              <ul className="-mx-2">
                {sections.deleted.map((duo) => (
                  <li key={duo.id}>
                    <DeletedAccountRow />
                  </li>
                ))}
              </ul>
            </Section>
          )}

          {sections.past.length > 0 && (
            <section className="mt-8 border-t border-border pt-3">
              <button
                type="button"
                onClick={() => setPastOpen((isOpen) => !isOpen)}
                aria-expanded={pastOpen}
                className="flex min-h-11 w-full items-center justify-between text-left"
              >
                <span className="text-[0.77rem] font-semibold uppercase tracking-wider text-muted-foreground">
                  Past matches · {sections.past.length}
                </span>
                <ChevronDown
                  className={cn(
                    "h-4 w-4 text-muted-foreground transition-transform",
                    pastOpen && "rotate-180",
                  )}
                  aria-hidden
                />
              </button>
              <AnimatePresence initial={false}>
                {pastOpen && (
                  <motion.ul
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    className="overflow-hidden"
                  >
                    {sections.past.map((item) => (
                      <li key={item.duo.id}>
                        <button
                          type="button"
                          onClick={() => openView(item.profile.id)}
                          className="flex min-h-14 w-full items-center gap-3 rounded-2xl px-1 py-2 text-left transition hover:bg-card"
                        >
                          <Photo
                            src={item.profile.thumbnails[0]}
                            alt=""
                            loading="lazy"
                            frameClassName="h-10 w-10 shrink-0 rounded-full opacity-70 grayscale"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium text-foreground/75">
                              {item.profile.name}
                            </span>
                            <span className="block text-xs text-muted-foreground">
                              Unmatched
                              {item.duo.endedAt ? ` · ${formatShortDate(item.duo.endedAt)}` : ""}
                            </span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </motion.ul>
                )}
              </AnimatePresence>
            </section>
          )}
          <div className="h-4" />
        </>
      )}

      <ProfileDetail
        open={viewable !== null && !viewedCard.loading}
        profile={viewed}
        signals={viewedCard.card?.signals ?? []}
        actions={!viewedDecided}
        // Everyone shown here already likes the student: answering is free.
        outOfLikes={false}
        onClose={closeView}
        onPass={() => {
          if (!viewed) return;
          const passed = viewed;
          closeView();
          likes.remove(passed.id);
          discoveryService.pass(passed.id).catch((error: unknown) => {
            likes.retry();
            toast({ title: "Couldn't pass right now", description: describeError(error) });
          });
        }}
        onLike={() => viewed && likeBack(viewed)}
        onReported={() => {
          if (!viewed) return;
          setGone((current) => new Set(current).add(viewed.id));
          likes.remove(viewed.id);
          closeView();
        }}
        onBlocked={() => {
          if (!viewed) return;
          const blocked = viewed;
          setGone((current) => new Set(current).add(blocked.id));
          closeView();
          blockProfile(blocked.id).then(
            () => {
              likes.remove(blocked.id);
              toast({ title: `${blocked.name} is blocked` });
            },
            (error: unknown) =>
              toast({ title: "Couldn't block right now", description: describeError(error) }),
          );
        }}
      />
      <LikesSheet
        mode={likesSheet}
        quota={likeQuota}
        onClose={() => setLikesSheet(null)}
      />
      <MatchMoment
        profile={match?.profile ?? null}
        viewerPhoto={currentUser?.thumbnails[0]}
        viewerName={currentUser?.name ?? ""}
        signals={match?.signals ?? []}
        firstMatch={!flags.firstMatchSeen}
        onKeepDiscovering={() => setMatch(null)}
        onStartDuo={() => {
          const duo = match ? activeDuoWith(duos, match.profile.id) : undefined;
          if (duo) navigate(duoPath(duo.id), { state: { fromMatch: true } });
          else navigate(ROUTES.matches);
        }}
      />
    </div>
  );
}

function topSentence(
  viewer: Parameters<typeof deriveSharedSignals>[0],
  profile: DiscoveryProfile,
): string {
  const [top] = deriveSharedSignals(viewer, profile);
  return top ? top.sentence : "You both said yes.";
}

function Section({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return (
    <section className="mt-7">
      <h2 className="font-shout mb-3 flex items-center gap-2 text-[1.3rem] uppercase leading-none text-marigold">
        {title}
        <span className="rounded-full bg-muted px-1.5 py-px text-[0.75rem] text-foreground/60">
          {count}
        </span>
      </h2>
      {children}
    </section>
  );
}

function NewMatchCard({
  item: { duo, profile },
  insight,
  now,
  onOpen,
}: {
  item: DuoItem;
  insight: string;
  /** The app's clock, for what's still waiting on the viewer. */
  now: number;
  onOpen: (duo: Duo) => void;
}) {
  const { isNew } = duoAttention(duo, now);
  return (
    <button
      type="button"
      onClick={() => onOpen(duo)}
      aria-label={`${profile.name}, ${profile.age}. ${insight} Open Duo`}
      className="on-paper relative flex h-60 w-40 -rotate-1 flex-col overflow-hidden rounded-[0.7rem] bg-background p-1.5 text-left card-shadow tap even:rotate-1"
    >
      <Photo src={profile.photos[0]} alt="" frameClassName="min-h-0 w-full flex-1 rounded-[0.45rem]" />
      {isNew && (
        <span className="absolute left-2.5 top-2.5 rounded-full bg-primary-strong px-2 py-0.5 text-[0.75rem] font-bold uppercase tracking-wider text-primary-foreground">
          New
        </span>
      )}
      <span className="block shrink-0 px-1.5 pb-1.5 pt-2">
        <span className="flex items-baseline gap-1">
          <span className="truncate font-display text-[1.2rem] leading-tight">{profile.name}</span>
          <span className="text-[1rem] font-semibold">{profile.age}</span>
        </span>
        <span className="mt-0.5 line-clamp-1 block text-[0.85rem] leading-snug text-muted-foreground">
          {insight}
        </span>
        <span className="mt-1 inline-flex items-center gap-1 text-[0.9rem] font-semibold text-primary-ink">
          Open Duo <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </span>
      </span>
    </button>
  );
}

function ActiveDuoCard({
  item: { duo, profile },
  viewerPhoto,
  now,
  onOpen,
}: {
  item: DuoItem;
  viewerPhoto: string | undefined;
  /** The app's clock: an invitation that has run out isn't news. */
  now: number;
  onOpen: (duo: Duo) => void;
}) {
  const summary = duoSummary(duo, profile.name, now);
  const last = lastActivityTitle(duo);
  return (
    <button
      type="button"
      onClick={() => onOpen(duo)}
      className="duo-card-surface flex w-full items-center gap-3.5 rounded-[1.4rem] p-4 text-left ring-1 ring-primary/10 transition hover:ring-primary/25 tap"
    >
      <DuoAvatars
        partnerPhoto={profile.thumbnails[0]}
        partnerName={profile.name}
        viewerPhoto={viewerPhoto}
        size={46}
        overlap={14}
        ringClassName="ring-card"
      />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="truncate font-title text-[1.08rem] leading-tight">
            {profile.name} &amp; You
          </span>
          {summary.flag && !duo.muted && (
            <span className="shrink-0 rounded-full bg-primary-strong px-2 py-0.5 text-[0.75rem] font-bold text-primary-foreground">
              {summary.text}
            </span>
          )}
        </span>
        <span className="mt-0.5 block truncate text-xs text-muted-foreground">
          {summary.flag
            ? `Your Duo · ${duo.moments.length} shared ${duo.moments.length === 1 ? "moment" : "moments"}`
            : summary.text}
          {last ? ` · ${last}` : ""}
        </span>
        <span className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-primary-ink">
          Continue Duo <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </span>
      </span>
    </button>
  );
}

function ConversationRow({
  item: { duo, profile },
  now,
  onOpen,
}: {
  item: DuoItem;
  /** The app's clock, for what's still waiting on the viewer. */
  now: number;
  onOpen: (duo: Duo) => void;
}) {
  const last = lastMessageOf(duo);
  const unread = duoAttention(duo, now).unreadMessages > 0 && !duo.muted;
  return (
    <button
      type="button"
      onClick={() => onOpen(duo)}
      className="flex min-h-16 w-full items-center gap-3 rounded-2xl px-2 py-2.5 text-left transition hover:bg-card"
    >
      <Photo
        src={profile.thumbnails[0]}
        alt=""
        loading="lazy"
        frameClassName="h-13 w-13 shrink-0 rounded-full"
      />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className={cn("truncate", unread ? "font-semibold" : "font-medium")}>
            {profile.name}
          </span>
          {profile.verified && <Verified size={13} />}
          {last && (
            <span className="ml-auto shrink-0 text-[0.77rem] text-muted-foreground">
              {formatListTime(last.time)}
            </span>
          )}
        </span>
        <span className="mt-0.5 flex items-center gap-2">
          <span
            className={cn(
              "min-w-0 flex-1 truncate text-sm",
              unread ? "font-medium text-foreground" : "text-muted-foreground",
            )}
          >
            {last?.from === "me" ? "You: " : ""}
            {last?.text}
          </span>
          {unread && <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-primary" aria-label="Unread" />}
        </span>
      </span>
    </button>
  );
}

function MatchesSkeleton() {
  return (
    <div className="mt-7" role="status" aria-label="Loading matches">
      <Skeleton className="h-3 w-24 rounded-full" />
      <div className="mt-3 flex gap-3">
        <Skeleton className="h-52 w-40 rounded-[1.4rem]" />
        <Skeleton className="h-52 w-40 rounded-[1.4rem]" />
      </div>
      <Skeleton className="mt-8 h-3 w-24 rounded-full" />
      <Skeleton className="mt-3 h-24 w-full rounded-[1.4rem]" />
    </div>
  );
}
