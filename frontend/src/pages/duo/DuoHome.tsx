import { useReducedMotion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { duoActivityPath, duoChatPath, duoMomentsPath, duoRoomPath, ROUTES } from "@/app/routes";
import { ProfileDetail } from "@/components/discovery/ProfileDetail";
import { opensOnCover } from "@/components/duo/activities/finishSeen";
import { DuoHeader } from "@/components/duo/DuoHeader";
import { NameProposalCard } from "@/components/duo/DuoNaming";
import { DuoSettingsSheet } from "@/components/duo/DuoSettingsSheet";
import { useDuoContext } from "@/components/duo/duoContext";
import { HangOut } from "@/components/duo/home/HangOut";
import { KeptStubs } from "@/components/duo/home/KeptStubs";
import { Masthead } from "@/components/duo/home/Masthead";
import { PlaySection } from "@/components/duo/home/PlaySection";
import { TalkSection } from "@/components/duo/home/TalkSection";
import { WelcomeIntro } from "@/components/duo/home/WelcomeIntro";
import { YourMove } from "@/components/duo/home/YourMove";
import { MomentDetailSheet } from "@/components/duo/moments/MomentDetailSheet";
import { useLift } from "@/components/motion/LiftFrom";
import { Skeleton } from "@/components/ui/Feedback";
import { useToast } from "@/components/ui/use-toast";
import { ACTIVITIES } from "@/config/activities";
import { CAN_GO_BACK, useBackNavigation } from "@/hooks/useBackNavigation";
import { useOverlayParam } from "@/hooks/useOverlayParam";
import { useScrolledPast } from "@/hooks/useScrolledPast";
import { useSendInvitation } from "@/hooks/useSendInvitation";
import { hangoutOverlap, planHighlights } from "@/lib/activities";
import {
  latestSentInvitation,
  momentPlace,
  sentInvitationLine,
  yourMoves,
  type YourMove as Move,
} from "@/lib/duo";
import { hangoutOpen, tonightsGame } from "@/lib/duoRecommendations";
import { gameCatalogue, gameState, isGame } from "@/lib/games/catalogue";
import { isRecord } from "@/lib/parse";
import { duoService } from "@/services";
import { describeError, isApiError } from "@/services/api";
import { useApp } from "@/state/useApp";
import type { ActivityKind, DuoRoomId, FirstHangoutRun, SharedMoment } from "@/types";

/** The welcome waits for the Match Moment's photos to settle. */
const WELCOME_DELAY_MS = 750;
/** New moments stay marked this long before they count as seen. */
const MOMENTS_SEEN_AFTER_MS = 2500;
/** Games along Play's rail, after tonight's. */
const RAIL = 4;

/**
 * The Duo home, as the last page of a notebook two people share: who it's
 * with, what's waiting for you (only when something is), then everything else
 * by what it's for: Play, Hang out, Talk, and what you've Kept. The sections
 * are simply there; the only motion is the Match Moment's photos arriving and,
 * on that first visit, the staple landing on them, and a game's drawing
 * lifting off the page into its cover.
 */
export default function DuoHome() {
  const { duo, profile, signals, viewer, partner, me, presence, contentLoading, openRoom } =
    useDuoContext();
  const navigate = useNavigate();
  const location = useLocation();
  const reduce = useReducedMotion();
  const { toast } = useToast();
  const app = useApp();
  const { flags, setFlag, clock, markMomentsSeen } = app;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [moment, setMoment] = useState<SharedMoment | null>(null);
  const [view, openView, closeView] = useOverlayParam("view");
  const back = useBackNavigation(ROUTES.matches);
  const invite = useSendInvitation(duo.id, partner.name);
  const playHead = useRef<HTMLHeadingElement>(null);
  const lift = useLift();
  const [topSentinel, scrolled] = useScrolledPast<HTMLDivElement>();

  // The Match Moment hands over with `fromMatch` in this history entry. It's read
  // once, then taken out of the entry, so coming Back here later (from the chat, a
  // game) is an ordinary visit: no staple landing again, no skipped loading.
  // `launched` (set as a game's drawing lifted off this page, so Back from its
  // cover finds the page already here) is spent the same way.
  const [fromMatch] = useState(() => isRecord(location.state) && location.state.fromMatch === true);
  useEffect(() => {
    if (!isRecord(location.state)) return;
    if (location.state.fromMatch !== true && location.state.launched !== true) return;
    const rest: Record<string, unknown> = { ...location.state };
    delete rest.fromMatch;
    delete rest.launched;
    navigate(
      { pathname: location.pathname, search: location.search, hash: location.hash },
      { replace: true, state: Object.keys(rest).length > 0 ? rest : null },
    );
  }, [location, navigate]);
  // The real wait: the Duo's runs and shared moments are still arriving.
  // Coming straight from the Match Moment there is nothing to wait for yet.
  const loading = contentLoading && !fromMatch;
  const fresh = duo.runs.length === 0 && duo.moments.length === 0 && duo.messages.length === 0;
  // The staple lands once, on the visit the Match Moment hands over; after that it's simply there.
  const [staple] = useState(() => fromMatch && !reduce);

  // The very first Duo introduces itself once; no tutorial, no tooltips. Whether
  // it's new is decided once its history is here (until then a Duo with games
  // behind it looks empty), and then kept.
  const [welcomeWanted, setWelcomeWanted] = useState<boolean | null>(() =>
    loading ? null : fresh && !flags.firstDuoWelcomeSeen,
  );
  if (welcomeWanted === null && !loading) setWelcomeWanted(fresh && !flags.firstDuoWelcomeSeen);
  const [welcomeOpen, setWelcomeOpen] = useState(false);
  // It waits for a sheet opened first, rather than landing underneath it.
  useEffect(() => {
    if (!welcomeWanted || settingsOpen) return;
    const timer = window.setTimeout(() => setWelcomeOpen(true), reduce ? 0 : WELCOME_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [welcomeWanted, settingsOpen, reduce]);
  const closeWelcome = () => {
    setWelcomeOpen(false);
    setWelcomeWanted(false);
    setFlag("firstDuoWelcomeSeen");
  };

  // Moments made since the last visit are marked new, then quietly count as seen.
  const [seenAt] = useState(duo.momentsSeenAt);
  useEffect(() => {
    const timer = window.setTimeout(() => markMomentsSeen(duo.id), MOMENTS_SEEN_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [duo.id, duo.moments.length, markMomentsSeen]);

  const moves = useMemo(() => yourMoves(duo, partner.name, clock), [duo, partner.name, clock]);
  const sentTo = latestSentInvitation(duo);
  const sent = sentInvitationLine(sentTo, partner.name, clock);
  const typing = app.isPartnerTyping(duo.id);
  const tonight = useMemo(
    () => tonightsGame(viewer, profile, duo, presence, clock, partner.name),
    [viewer, profile, duo, presence, clock, partner.name],
  );
  const games = useMemo(
    () => gameCatalogue(duo, presence).flatMap((group) => group.kinds),
    [duo, presence],
  );
  // The rail: whatever's your turn first, then the catalogue's own order (live games first when they're here).
  const rail = useMemo(() => {
    const yourTurn = (kind: ActivityKind) => gameState(duo, kind, partner.name).tone === "turn";
    const rest = games.filter((kind) => kind !== tonight.kind);
    return [...rest.filter(yourTurn), ...rest.filter((kind) => !yourTurn(kind))].slice(0, RAIL);
  }, [games, tonight.kind, duo, partner.name]);
  const warmedUp = hangoutOpen(duo);
  const savedPlan = duo.runs.find(
    (run): run is FirstHangoutRun => run.id === duo.savedPlanRunId && run.kind === "first_hangout",
  );
  const plan =
    savedPlan?.mine && savedPlan.theirs
      ? planHighlights(hangoutOverlap(savedPlan.mine, savedPlan.theirs)).join(" · ") || null
      : null;

  /**
   * A game opens as it does from Games: on its cover, its drawing lifting from
   * `mark` into it (or, under way or on a finish you haven't seen, straight in,
   * with no cover to land on). Talk and hang-out activities are still their
   * rooms' screens, and open over the room's colours.
   */
  const openActivity = (kind: ActivityKind, mark: HTMLElement | null) => {
    if (!isGame(kind)) {
      openRoom(ACTIVITIES[kind].room, mark, duoActivityPath(duo.id, kind));
      return;
    }
    const lifting = reduce !== true && mark !== null && opensOnCover(duo, kind);
    if (lifting) {
      lift.capture(mark);
      // Back from the cover, its drawing lands here: this page has to be
      // there already, not fading in under it (DuoLayout skips the entrance
      // of a page that "launched").
      const here = isRecord(location.state) ? location.state : {};
      navigate(location, { replace: true, state: { ...here, launched: true } });
    }
    navigate(duoActivityPath(duo.id, kind), { state: { ...CAN_GO_BACK, ...(lifting ? { launched: true } : {}) } });
  };
  const openPlace = (room: DuoRoomId, activity: ActivityKind | null, from: HTMLElement | null) => {
    if (activity) {
      // From a line or a button, not a drawing: a game opens without a lift.
      openActivity(activity, isGame(activity) ? null : from);
      return;
    }
    if (room === "moments") {
      navigate(duoMomentsPath(duo.id), { state: CAN_GO_BACK });
      return;
    }
    openRoom(room, from, duoRoomPath(duo.id, room));
  };
  const openChat = () => navigate(duoChatPath(duo.id), { state: CAN_GO_BACK });

  // Seeing an invitation tells the other person it arrived ("Waiting for you…").
  const incomingId = moves.find((move) => move.kind === "invitation")?.invitationId;
  const { seeInvitation } = app;
  useEffect(() => {
    if (incomingId) seeInvitation(duo.id, incomingId);
  }, [incomingId, duo.id, seeInvitation]);

  const answer = (invitationId: string, accept: boolean) =>
    app.respondToInvitation(duo.id, invitationId, accept).catch((error: unknown) =>
      toast({
        title: isApiError(error) && error.code === "invitation_expired"
          ? "That invitation has expired"
          : "Couldn't answer that invitation",
        description: describeError(error),
      }),
    );
  const join = (move: Move) => {
    if (move.invitationId) void answer(move.invitationId, true);
    openPlace(move.room, move.activity, null);
  };
  const notNow = (move: Move) => {
    if (move.invitationId) void answer(move.invitationId, false);
    toast({ title: "No rush", description: `${partner.name} will see you'll join another time.` });
  };

  return (
    <div className="relative pb-[max(2.5rem,env(safe-area-inset-bottom))]">
      <div ref={topSentinel} className="pointer-events-none absolute inset-x-0 top-40 h-px" aria-hidden />
      <DuoHeader
        scrolled={scrolled}
        partner={partner}
        me={me}
        subtitle={typing ? `${partner.name} is typing…` : "Your Duo"}
        muted={duo.muted}
        onBack={back}
        backLabel="Back to Matches"
        onMore={() => setSettingsOpen(true)}
      />

      <main className="mx-auto max-w-md">
        <Masthead
          partner={partner}
          me={me}
          signals={signals}
          presence={presence}
          matchedAt={duo.createdAt}
          now={clock}
          staple={staple}
          onViewProfile={() => openView("profile")}
        />
        <NameProposalCard
          naming={duo.naming}
          partnerName={partner.name}
          onAnswer={async (accept) => {
            await app.answerDuoName(duo.id, accept);
            toast({ title: accept ? "Your Duo has a name" : "Name declined" });
          }}
        />

        {loading ? (
          <DuoSkeleton />
        ) : (
          <>
            <YourMove
              moves={moves}
              sent={sent}
              partner={partner}
              onJoin={join}
              onNotNow={notNow}
              onOpen={(move, from) => openPlace(move.room, move.activity, from)}
              onGo={() => sentTo && openPlace(sentTo.room, sentTo.activity, null)}
              onFocusAway={() => playHead.current?.focus()}
            />
            <PlaySection
              duo={duo}
              partnerName={partner.name}
              tonight={tonight}
              rail={rail}
              total={games.length}
              fresh={fresh}
              onPlay={openActivity}
              onAllGames={(from) => openRoom("games", from, duoRoomPath(duo.id, "games"))}
              headingRef={playHead}
            />
            <HangOut
              duo={duo}
              open={warmedUp}
              plan={plan}
              partnerName={partner.name}
              presence={presence}
              now={clock}
              onOpen={(room, from) => openPlace(room, null, from)}
              onInvite={(room) => invite(room, null)}
            />
            <TalkSection
              duo={duo}
              partner={partner}
              typing={typing}
              now={clock}
              memories={warmedUp}
              onOpenChat={openChat}
              onQuestion={(from) => openActivity("our_questions", from)}
              onMemory={(from) => openActivity("campus_memory", from)}
            />
            <KeptStubs
              moments={duo.moments}
              seenAt={seenAt}
              onOpen={setMoment}
              onAll={() => navigate(duoMomentsPath(duo.id), { state: CAN_GO_BACK })}
            />
            <p className="mx-5 mt-10 text-center text-[0.8125rem] text-muted-foreground">
              Only you two can see this Duo
            </p>
          </>
        )}
      </main>

      <DuoSettingsSheet
        open={settingsOpen}
        name={partner.name}
        muted={duo.muted}
        afterDark={duo.afterDark}
        naming={duo.naming}
        onProposeName={async (name) => {
          await app.proposeDuoName(duo.id, name);
          toast({ title: `Sent to ${partner.name}` });
        }}
        onAnswerName={(accept) => app.answerDuoName(duo.id, accept)}
        onSetBoard={(change) => {
          app.setDuoBoard(duo.id, change).catch((error: unknown) =>
            toast({ title: "Couldn't change that right now", description: describeError(error) }),
          );
        }}
        onClose={() => setSettingsOpen(false)}
        onToggleAfterDark={(on) => {
          app.setDuoAfterDark(duo.id, on).then(
            () => toast({ title: on ? "After dark on" : "After dark off" }),
            (error: unknown) =>
              toast({ title: "Couldn't change that right now", description: describeError(error) }),
          );
        }}
        onToggleMute={(muted) => {
          app.setDuoMuted(duo.id, muted).then(
            () => toast({ title: muted ? "Notifications muted" : "Notifications on" }),
            (error: unknown) =>
              toast({ title: "Couldn't change that right now", description: describeError(error) }),
          );
        }}
        onViewProfile={() => {
          setSettingsOpen(false);
          openView("profile");
        }}
        onReport={(reason, detail) => duoService.report(duo.id, reason, detail)}
        onBlock={() => {
          setSettingsOpen(false);
          app.blockProfile(profile.id).then(
            () => {
              navigate(ROUTES.matches, { replace: true });
              toast({ title: `${partner.name} is blocked` });
            },
            (error: unknown) =>
              toast({ title: "Couldn't block right now", description: describeError(error) }),
          );
        }}
        onUnmatch={() => {
          setSettingsOpen(false);
          app.unmatch(duo.id);
          navigate(ROUTES.matches, { replace: true });
          toast({ title: `You unmatched ${partner.name}` });
        }}
      />

      <MomentDetailSheet
        moment={moment}
        onClose={() => setMoment(null)}
        onRevisit={(item) => {
          setMoment(null);
          const place = momentPlace(item);
          openPlace(place.room, place.activity, null);
        }}
      />

      <ProfileDetail
        open={view === "profile"}
        profile={profile}
        signals={signals}
        actions={false}
        onClose={closeView}
      />

      <WelcomeIntro open={welcomeOpen} onStart={closeWelcome} />
    </div>
  );
}

/** While the Duo's history arrives: the shape of the sections to come, in the same rhythm. */
function DuoSkeleton() {
  const head = <Skeleton className="mx-5 mb-3 mt-[34px] h-6 w-24 rounded-[4px]" />;
  return (
    <div role="status" aria-label="Loading your Duo">
      {head}
      <Skeleton className="mx-3.5 h-[132px] rotate-[0.6deg] rounded-[10px]" />
      <div className="flex gap-3.5 overflow-hidden px-5 pt-[18px]">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-[108px] w-[108px] shrink-0 rounded-md" />
        ))}
      </div>
      {head}
      <div className="mx-4 grid grid-cols-3 gap-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-[92px] rounded-[3px]" />
        ))}
      </div>
      {head}
      <div className="mx-5">
        <Skeleton className="h-10 w-2/3 rounded-[18px]" />
        <Skeleton className="mt-3 h-12 rounded-full" />
      </div>
    </div>
  );
}
