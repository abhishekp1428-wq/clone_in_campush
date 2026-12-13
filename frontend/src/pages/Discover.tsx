import { CloudOff } from "lucide-react";
import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { duoPath, ROUTES } from "@/app/routes";
import { ActionBar } from "@/components/discovery/ActionBar";
import { DeckEmptyState } from "@/components/discovery/DeckEmptyState";
import { DiscoverHeader } from "@/components/discovery/DiscoverHeader";
import { DiscoverIntro } from "@/components/discovery/DiscoverIntro";
import { FilterSheet } from "@/components/discovery/FilterSheet";
import { LikesSheet, type LikesSheetMode } from "@/components/discovery/LikesSheet";
import { MatchMoment } from "@/components/discovery/MatchMoment";
import { PassToast } from "@/components/discovery/PassToast";
import { ProfileDetail } from "@/components/discovery/ProfileDetail";
import { SetMeUp } from "@/components/discovery/SetMeUp";
import {
  SwipeCard,
  type SwipeCardHandle,
  type SwipeDirection,
} from "@/components/discovery/SwipeCard";
import { EmptyState, ProfileCardSkeleton } from "@/components/ui/Feedback";
import { useToast } from "@/components/ui/use-toast";
import { EMPTY_FILTERS } from "@/config/discovery";
import { useDiscoverDeck } from "@/hooks/useDiscoverDeck";
import { useOverlayParam } from "@/hooks/useOverlayParam";
import { useStableCallback } from "@/hooks/useStableCallback";
import { useViewedCard } from "@/hooks/useViewedCard";
import { cardVariantFor } from "@/lib/discovery";
import { whyFromSignals } from "@/lib/sharedContext";
import { activeDuoWith } from "@/lib/duo";
import { discoveryService, type DiscoveryCard } from "@/services";
import { describeError } from "@/services/api";
import { useApp } from "@/state/useApp";
import type { DiscoveryPreferences, DiscoveryProfile, ProfileId } from "@/types";

/** Cards rendered in the stack: the current one and the next behind it. */
const VISIBLE_STACK = 2;

export default function Discover() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const {
    duos,
    currentUser,
    preferences,
    updatePreferences,
    likeQuota,
    flags,
    setFlag,
    likeProfile,
    blockProfile,
  } = useApp();

  const [viewId, openView, closeView] = useOverlayParam("view");
  const [restoredId, setRestoredId] = useState<ProfileId | null>(null);
  /** The pass Undo can take back (the server has the final say). */
  const [lastPassId, setLastPassId] = useState<ProfileId | null>(null);
  const [match, setMatch] = useState<DiscoveryCard | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [likesSheet, setLikesSheet] = useState<LikesSheetMode | null>(null);
  const [setMeUpOpen, setSetMeUpOpen] = useState(false);
  const [passKey, setPassKey] = useState<number | null>(null);
  // First arrival: the intro plays, reveals the cards as it fades, then unmounts.
  const [intro, setIntro] = useState<"playing" | "revealing" | "done">(
    flags.discoverIntroSeen ? "done" : "playing",
  );
  const introDone = intro !== "playing";
  const topCard = useRef<SwipeCardHandle>(null);

  // Likes on their way to the server: their profile can't be decided on again.
  const [inFlight, setInFlight] = useState<ReadonlySet<ProfileId>>(() => new Set());
  const deck = useDiscoverDeck(preferences);
  // The server decides every like; this only saves a pointless request.
  // null remaining is an unlimited plan, which is never out.
  const outOfLikes = likeQuota?.remaining != null && likeQuota.remaining <= 0;
  const top = deck.cards[0];

  // Reported or blocked from their profile: closing it is a history step (not
  // instant), and they must not be looked up again meanwhile (now hidden).
  const [gone, setGone] = useState<ReadonlySet<ProfileId>>(() => new Set());
  const viewable = viewId && !gone.has(viewId) ? viewId : null;
  const viewed = useViewedCard(viewable, deck.cards);
  const viewedProfile = viewed.card?.profile ?? null;
  const viewedDecided =
    !viewed.actionable || (viewedProfile ? inFlight.has(viewedProfile.id) : true);

  const countFor = useCallback(
    (prefs: DiscoveryPreferences, signal: AbortSignal) => discoveryService.count(prefs, signal),
    [],
  );

  // ------------------------------------------------------------- actions

  const commitLike = (profile: DiscoveryProfile, fromDetail: boolean) => {
    const card =
      deck.remove(profile.id) ??
      (viewed.card?.profile.id === profile.id ? viewed.card : undefined);
    if (profile.id === restoredId) setRestoredId(null);
    setLastPassId(null); // Undo only ever takes back the last decision
    setPassKey(null);
    setInFlight((current) => new Set(current).add(profile.id));
    const settle = () =>
      setInFlight((current) => {
        const next = new Set(current);
        next.delete(profile.id);
        return next;
      });
    likeProfile(profile).then(
      (outcome) => {
        settle();
        if (outcome === "noLikes") {
          // Nothing was spent or saved: they're still there to like later.
          if (card) deck.putFront(card);
          setLikesSheet("blocked");
        } else if (outcome === "matched" && card) {
          setMatch(card);
          // The first-ever match explains what a Duo is; later ones don't need to.
          setFlag("firstMatchSeen");
        } else if (fromDetail) toast({ title: "Like sent" });
      },
      (error: unknown) => {
        settle();
        if (card) deck.putFront(card);
        toast({ title: "Couldn't send that like", description: describeError(error) });
      },
    );
  };

  const commitPass = (profile: DiscoveryProfile) => {
    const card = deck.remove(profile.id);
    if (profile.id === restoredId) setRestoredId(null);
    setLastPassId(profile.id);
    setPassKey(Date.now());
    discoveryService.pass(profile.id).catch((error: unknown) => {
      // It didn't count: they come back to the front.
      if (card) deck.putFront(card);
      setLastPassId(null);
      setPassKey(null);
      toast({ title: "Couldn't pass right now", description: describeError(error) });
    });
  };

  // Stable identities, so the memoised cards don't re-render mid-animation.
  const beforeLike = useStableCallback(() => {
    if (!outOfLikes) return true;
    setLikesSheet("blocked");
    return false;
  });

  // The card has already left the screen; the re-render that promotes the next
  // card and mounts the one behind it runs as a transition, so it can't drop frames.
  const handleSwipe = useStableCallback(
    (profile: DiscoveryProfile, direction: SwipeDirection) => {
      startTransition(() => {
        if (direction === "right") commitLike(profile, false);
        else commitPass(profile);
      });
    },
  );

  const handleView = useStableCallback((profile: DiscoveryProfile) => openView(profile.id));

  const visibleCards = useMemo(
    () =>
      deck.cards.slice(0, VISIBLE_STACK).map((entry) => ({
        entry,
        variant: cardVariantFor(entry.profile, entry.signals),
        why: whyFromSignals(entry.signals),
      })),
    [deck.cards],
  );

  const undo = useStableCallback(() => {
    if (!lastPassId) return;
    setLastPassId(null);
    setPassKey(null);
    discoveryService.undoPass().then(
      (card) => {
        if (!card) {
          toast({ title: "There's nothing to undo" });
          return;
        }
        startTransition(() => {
          deck.putFront(card);
          setRestoredId(card.profile.id);
        });
      },
      (error: unknown) => toast({ title: "Couldn't undo", description: describeError(error) }),
    );
  });

  const hideToast = useCallback(() => setPassKey(null), []);

  const likeFromDetail = (profile: DiscoveryProfile) => {
    if (outOfLikes) {
      setLikesSheet("blocked");
      return;
    }
    closeView();
    // The profile view slides away while the like (and a possible Match Moment)
    // renders in the background.
    startTransition(() => commitLike(profile, true));
  };

  const passFromDetail = (profile: DiscoveryProfile) => {
    closeView();
    startTransition(() => commitPass(profile));
  };

  /** Reported or blocked: they leave the deck, and Undo can no longer bring back a pass on them. */
  const dropFromDeck = (id: ProfileId) => {
    setGone((current) => new Set(current).add(id));
    deck.remove(id);
    if (lastPassId === id) setLastPassId(null);
    if (restoredId === id) setRestoredId(null);
  };

  // Keyboard: ← pass, → like, ↑ view, U undo.
  const overlayOpen = Boolean(viewId || match || filtersOpen || likesSheet || setMeUpOpen);
  const keyActions = useRef({ top, undo, openView, overlayOpen });
  useEffect(() => {
    keyActions.current = { top, undo, openView, overlayOpen };
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const { top: current, overlayOpen: blocked } = keyActions.current;
      if (blocked || event.defaultPrevented) return;
      const target = event.target;
      if (target instanceof HTMLElement && target.closest("input, textarea, select")) return;
      if (event.key === "ArrowLeft" && current) topCard.current?.swipe("left");
      else if (event.key === "ArrowRight" && current) topCard.current?.swipe("right");
      else if (event.key === "ArrowUp" && current) keyActions.current.openView(current.profile.id);
      else if (event.key.toLowerCase() === "u") keyActions.current.undo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const clearFilters = () => {
    updatePreferences({ filters: EMPTY_FILTERS }).catch((error: unknown) =>
      toast({ title: "Couldn't clear the filters", description: describeError(error) }),
    );
  };

  const showDeck = introDone && deck.status !== "loading";

  return (
    // Exactly one screen tall, so the action buttons always sit above the floating nav.
    <div className="flex min-h-app-tab flex-col px-4 pt-[max(1rem,env(safe-area-inset-top))]">
      <DiscoverHeader
        likesRemaining={likeQuota?.remaining ?? null}
        onLikes={() => setLikesSheet("info")}
        onSetMeUp={() => setSetMeUpOpen(true)}
      />

      {/* Card area: takes whatever height is left; the empty state sizes it instead.
          (People who already like you live at the top of Matches.) */}
      <div className="relative mx-auto mt-3.5 w-full max-w-md flex-1 min-h-68 max-h-[680px]">
        {!showDeck ? (
          <div className="absolute inset-0" role="status" aria-label="Loading Discover">
            <ProfileCardSkeleton />
          </div>
        ) : deck.status === "error" ? (
          <EmptyState
            icon={CloudOff}
            title="Couldn't load Discover."
            body="Check your connection and try again."
            action={
              <button
                type="button"
                onClick={deck.retry}
                className="min-h-12 rounded-full bg-primary px-8 text-sm font-semibold text-ink tap"
              >
                Try again
              </button>
            }
          />
        ) : deck.cards.length === 0 ? (
          deck.emptyReason === null ? (
            <div className="absolute inset-0" role="status" aria-label="Loading Discover">
              <ProfileCardSkeleton />
            </div>
          ) : (
            <DeckEmptyState
              kind={deck.emptyReason}
              onAdjustFilters={() => setFiltersOpen(true)}
              onClearFilters={clearFilters}
              onComeBackLater={() => navigate(ROUTES.matches)}
              onSetMeUp={() => setSetMeUpOpen(true)}
            />
          )
        ) : (
          <div className="swipe-deck absolute inset-0" aria-label="Discovery queue">
            {visibleCards.map(({ entry, variant, why }, i) => (
              <SwipeCard
                key={entry.profile.id}
                ref={i === 0 ? topCard : undefined}
                entry={entry}
                variant={variant}
                stackIndex={i}
                why={why}
                enterFromLeft={i === 0 && entry.profile.id === restoredId}
                beforeLike={beforeLike}
                onSwipe={handleSwipe}
                onView={handleView}
              />
            ))}
          </div>
        )}
        <PassToast passKey={passKey} onUndo={undo} onHide={hideToast} />
      </div>

      {showDeck && deck.cards.length > 0 && (
        <ActionBar
          canUndo={lastPassId !== null}
          outOfLikes={outOfLikes}
          disabled={!top}
          onUndo={undo}
          onPass={() => topCard.current?.swipe("left")}
          onLike={() => topCard.current?.swipe("right")}
          onView={() => top && openView(top.profile.id)}
        />
      )}

      <ProfileDetail
        open={viewable !== null && !viewed.loading}
        profile={viewedProfile}
        signals={viewed.card?.signals ?? []}
        actions={!viewedDecided}
        outOfLikes={outOfLikes}
        onClose={closeView}
        onPass={() => viewedProfile && passFromDetail(viewedProfile)}
        onLike={() => viewedProfile && likeFromDetail(viewedProfile)}
        onReported={() => {
          if (!viewedProfile) return;
          dropFromDeck(viewedProfile.id);
          closeView();
        }}
        onBlocked={() => {
          if (!viewedProfile) return;
          const blocked = viewedProfile;
          setGone((current) => new Set(current).add(blocked.id));
          closeView();
          blockProfile(blocked.id).then(
            () => {
              dropFromDeck(blocked.id);
              toast({ title: `${blocked.name} is blocked` });
            },
            (error: unknown) =>
              toast({ title: "Couldn't block right now", description: describeError(error) }),
          );
        }}
      />

      <FilterSheet open={filtersOpen} onClose={() => setFiltersOpen(false)} countFor={countFor} />
      <LikesSheet
        mode={likesSheet}
        quota={likeQuota}
        onClose={() => setLikesSheet(null)}
      />
      <SetMeUp
        open={setMeUpOpen}
        onClose={() => setSetMeUpOpen(false)}
        onLiked={(card, outcome) => {
          // Liked through the pick: they don't come up in the deck to be liked again.
          deck.remove(card.profile.id);
          // A like is a decision, as in the deck: the server forgets the last
          // pass, so Undo stops offering it.
          setLastPassId(null);
          setPassKey(null);
          if (outcome === "matched") {
            setSetMeUpOpen(false);
            setMatch(card);
            setFlag("firstMatchSeen");
          }
        }}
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

      {intro !== "done" && (
        <DiscoverIntro
          onReveal={() => {
            setIntro("revealing");
            setFlag("discoverIntroSeen");
          }}
          onDone={() => setIntro("done")}
        />
      )}
    </div>
  );
}
