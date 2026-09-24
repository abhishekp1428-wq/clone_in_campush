import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { duoPath, ROUTES } from "@/app/routes";
import { ActionBar } from "@/components/discovery/ActionBar";
import { DeckEmptyState, type DeckEmptyKind } from "@/components/discovery/DeckEmptyState";
import { DiscoverHeader } from "@/components/discovery/DiscoverHeader";
import { DiscoverIntro } from "@/components/discovery/DiscoverIntro";
import { FilterSheet } from "@/components/discovery/FilterSheet";
import { LikesSheet, type LikesSheetMode } from "@/components/discovery/LikesSheet";
import { MatchMoment } from "@/components/discovery/MatchMoment";
import { PassToast } from "@/components/discovery/PassToast";
import { ProfileDetail } from "@/components/discovery/ProfileDetail";
import {
  SwipeCard,
  type SwipeCardHandle,
  type SwipeDirection,
} from "@/components/discovery/SwipeCard";
import { ProfileCardSkeleton } from "@/components/ui/Feedback";
import { useToast } from "@/components/ui/use-toast";
import { activeFilterCount, EMPTY_FILTERS } from "@/config/discovery";
import { planFor } from "@/config/plans";
import { useOverlayParam } from "@/hooks/useOverlayParam";
import { useStableCallback } from "@/hooks/useStableCallback";
import { useSimulatedLoad } from "@/hooks/useSimulatedLoad";
import { buildQueue, cardVariantFor, matchesPreferences } from "@/lib/discovery";
import { deriveSharedSignals, getWhyYoureSeeingThem } from "@/lib/sharedContext";
import { profileRepository } from "@/services";
import { duoIdFor } from "@/state/social";
import { useApp } from "@/state/useApp";
import type { DiscoveryPreferences, DiscoveryProfile, ProfileId } from "@/types";

/** Cards rendered in the stack: the current one and the next behind it. */
const VISIBLE_STACK = 2;
const LOAD_MS = 650;

export default function Discover() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const {
    currentUser,
    plan,
    preferences,
    updatePreferences,
    likedIds,
    passedIds,
    blockedIds,
    lastPass,
    likeQuota,
    duos,
    flags,
    setFlag,
    likeProfile,
    passProfile,
    undoPass,
    hideProfile,
    blockProfile,
  } = useApp();

  const [viewId, openView, closeView] = useOverlayParam("view");
  const [restoredId, setRestoredId] = useState<ProfileId | null>(null);
  const [match, setMatch] = useState<DiscoveryProfile | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [likesSheet, setLikesSheet] = useState<LikesSheetMode | null>(null);
  const [passKey, setPassKey] = useState<number | null>(null);
  // First arrival: the intro plays, reveals the cards as it fades, then unmounts.
  const [intro, setIntro] = useState<"playing" | "revealing" | "done">(
    flags.discoverIntroSeen ? "done" : "playing",
  );
  const introDone = intro !== "playing";
  const loading = useSimulatedLoad("discover", LOAD_MS) && intro === "done";
  const topCard = useRef<SwipeCardHandle>(null);

  const profiles = profileRepository.list();
  const outOfLikes = likeQuota.remaining <= 0;

  const excluded = useMemo(
    () =>
      new Set<ProfileId>([
        ...likedIds,
        ...passedIds,
        ...blockedIds,
        ...duos.map((duo) => duo.profileId),
      ]),
    [likedIds, passedIds, blockedIds, duos],
  );

  const queue = useMemo(
    () =>
      buildQueue(profiles, {
        viewer: currentUser,
        excluded,
        preferences,
        frontId: restoredId,
      }),
    [profiles, currentUser, excluded, preferences, restoredId],
  );

  const countFor = useCallback(
    (prefs: DiscoveryPreferences) =>
      profiles.filter((p) => !excluded.has(p.id) && matchesPreferences(p, prefs)).length,
    [profiles, excluded],
  );

  const filterCount = activeFilterCount(preferences.filters);
  const emptyKind: DeckEmptyKind =
    profiles.every((p) => blockedIds.includes(p.id))
      ? "none"
      : filterCount > 0 && countFor({ ...preferences, filters: EMPTY_FILTERS }) > 0
        ? "filtered"
        : "exhausted";

  const top = queue[0];
  const viewed = viewId ? (profiles.find((p) => p.id === viewId) ?? null) : null;
  const viewedDecided = viewed ? excluded.has(viewed.id) : true;

  // ------------------------------------------------------------- actions

  const commitLike = (profile: DiscoveryProfile, fromDetail: boolean) => {
    const outcome = likeProfile(profile);
    if (profile.id === restoredId) setRestoredId(null);
    setPassKey(null);
    if (outcome === "matched") {
      setMatch(profile);
      // The first-ever match explains what a Duo is; later ones don't need to.
      setFlag("firstMatchSeen");
    } else if (outcome === "noLikes") setLikesSheet("blocked");
    else if (fromDetail) toast({ title: "Like sent" });
  };

  const commitPass = (profile: DiscoveryProfile) => {
    passProfile(profile);
    if (profile.id === restoredId) setRestoredId(null);
    setPassKey(Date.now());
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
      queue.slice(0, VISIBLE_STACK).map((entry) => ({
        entry,
        variant: cardVariantFor(entry.profile, entry.signals),
        why: getWhyYoureSeeingThem(entry.profile, currentUser),
      })),
    [queue, currentUser],
  );

  const undo = useCallback(() => {
    startTransition(() => {
      const restored = undoPass();
      setPassKey(null);
      if (restored) setRestoredId(restored);
    });
  }, [undoPass]);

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

  // Keyboard: ← pass, → like, ↑ view, U undo.
  const overlayOpen = Boolean(viewId || match || filtersOpen || likesSheet);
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

  const matchSignals = useMemo(
    () => (match ? deriveSharedSignals(currentUser, match) : []),
    [match, currentUser],
  );
  const viewedSignals = useMemo(
    () => (viewed ? deriveSharedSignals(currentUser, viewed) : []),
    [viewed, currentUser],
  );

  const showDeck = introDone && !loading;

  return (
    // Exactly one screen tall, so the action buttons always sit above the floating nav.
    <div className="flex min-h-app-tab flex-col px-4 pt-[max(1rem,env(safe-area-inset-top))]">
      <DiscoverHeader
        likesRemaining={likeQuota.remaining}
        onLikes={() => setLikesSheet("info")}
      />

      {/* Card area: takes whatever height is left; the empty state sizes it instead.
          (People who already like you live at the top of Matches.) */}
      <div className="relative mx-auto mt-3.5 w-full max-w-md flex-1 min-h-[17rem] max-h-[680px]">
        {!showDeck ? (
          <div className="absolute inset-0">
            <ProfileCardSkeleton />
          </div>
        ) : queue.length === 0 ? (
          <DeckEmptyState
            kind={emptyKind}
            onAdjustFilters={() => setFiltersOpen(true)}
            onClearFilters={() => updatePreferences({ filters: EMPTY_FILTERS })}
            onComeBackLater={() => navigate(ROUTES.matches)}
          />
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

      {showDeck && queue.length > 0 && (
        <ActionBar
          canUndo={lastPass !== null}
          outOfLikes={outOfLikes}
          disabled={!top}
          onUndo={undo}
          onPass={() => topCard.current?.swipe("left")}
          onLike={() => topCard.current?.swipe("right")}
          onView={() => top && openView(top.profile.id)}
        />
      )}

      <ProfileDetail
        open={viewId !== null}
        profile={viewed}
        signals={viewedSignals}
        actions={!viewedDecided}
        outOfLikes={outOfLikes}
        onClose={closeView}
        onPass={() => viewed && passFromDetail(viewed)}
        onLike={() => viewed && likeFromDetail(viewed)}
        onReported={() => {
          if (!viewed) return;
          hideProfile(viewed.id);
          closeView();
        }}
        onBlocked={() => {
          if (!viewed) return;
          blockProfile(viewed.id);
          closeView();
          toast({ title: `${viewed.name} is blocked` });
        }}
      />

      <FilterSheet open={filtersOpen} onClose={() => setFiltersOpen(false)} countFor={countFor} />
      <LikesSheet
        mode={likesSheet}
        quota={likeQuota}
        plan={planFor(plan)}
        onClose={() => setLikesSheet(null)}
      />
      <MatchMoment
        profile={match}
        viewerPhoto={currentUser?.photos[0]}
        viewerName={currentUser?.name ?? ""}
        signals={matchSignals}
        firstMatch={!flags.firstMatchSeen}
        onKeepDiscovering={() => setMatch(null)}
        onStartDuo={() => {
          if (!match) return;
          navigate(duoPath(duoIdFor(match.id)), { state: { fromMatch: true } });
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
