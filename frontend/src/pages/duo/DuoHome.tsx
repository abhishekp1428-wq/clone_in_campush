import { motion, useReducedMotion, type Variants } from "framer-motion";
import { CalendarHeart, Compass, Send } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { duoActivityPath, duoChatPath, duoMomentsPath, duoRoomPath, ROUTES } from "@/app/routes";
import { ProfileDetail } from "@/components/discovery/ProfileDetail";
import { DuoHeader } from "@/components/duo/DuoHeader";
import { DuoSettingsSheet } from "@/components/duo/DuoSettingsSheet";
import { useDuoContext } from "@/components/duo/duoContext";
import { ConversationPreview } from "@/components/duo/home/ConversationPreview";
import { DuoHero } from "@/components/duo/home/DuoHero";
import {
  DuoSection,
  FeaturedExperience,
  ResumeCard,
  RoomRail,
  StarterPicks,
  type OpenExperience,
} from "@/components/duo/home/Experiences";
import { ExperiencesSheet } from "@/components/duo/home/ExperiencesSheet";
import { IncomingInvitation, SentInvitation } from "@/components/duo/home/Invitations";
import { MomentsWall } from "@/components/duo/home/MomentsWall";
import { WelcomeIntro } from "@/components/duo/home/WelcomeIntro";
import { MomentDetailSheet } from "@/components/duo/moments/MomentDetailSheet";
import { Skeleton } from "@/components/ui/Feedback";
import { useToast } from "@/components/ui/use-toast";
import { ROOMS } from "@/config/rooms";
import { CAN_GO_BACK, useBackNavigation } from "@/hooks/useBackNavigation";
import { useMusicPlayer } from "@/hooks/useMediaPlayers";
import { useOverlayParam } from "@/hooks/useOverlayParam";
import { useScrolledPast } from "@/hooks/useScrolledPast";
import { hangoutOverlap, planHighlights } from "@/lib/activities";
import { formatShortDate } from "@/lib/date";
import { duoMoodLine, pendingInvitation, resumeItems } from "@/lib/duo";
import { getRecommendedDuoExperience, roomReasons, visibleRooms } from "@/lib/duoRecommendations";
import { EASE_OUT_QUINT } from "@/lib/motion";
import { isRecord } from "@/lib/parse";
import { duoService } from "@/services";
import { describeError, isApiError } from "@/services/api";
import { useApp } from "@/state/useApp";
import type { ActivityKind, DuoRoomId, FirstHangoutRun, SharedMoment } from "@/types";

/** The welcome waits for the Match Moment's photos to settle. */
const WELCOME_DELAY_MS = 750;
/** New moments stay marked this long before they count as seen. */
const MOMENTS_SEEN_AFTER_MS = 2500;

const SECTION: Variants = {
  hidden: { opacity: 0, y: 14 },
  show: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: { duration: 0.4, ease: EASE_OUT_QUINT, delay: 0.06 + i * 0.06 },
  }),
};

/**
 * The Duo home, in priority order: who you're with and why you're connected,
 * what you can do together (with anything in progress first), the rooms, the
 * conversation, and your moments. Chat never takes over the page.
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
  const player = useMusicPlayer();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [sheet, setSheet] = useState<"browse" | "invite" | null>(null);
  const [moment, setMoment] = useState<SharedMoment | null>(null);
  const [view, openView, closeView] = useOverlayParam("view");
  const back = useBackNavigation(ROUTES.matches);
  const [topSentinel, scrolled] = useScrolledPast<HTMLDivElement>();

  const fromMatch = isRecord(location.state) && location.state.fromMatch === true;
  // The real wait: the Duo's runs and shared moments are still arriving.
  // Coming straight from the Match Moment there is nothing to wait for yet.
  const loading = contentLoading && !fromMatch;
  const fresh = duo.runs.length === 0 && duo.moments.length === 0 && duo.messages.length === 0;

  // The very first Duo introduces itself once; no tutorial, no tooltips.
  const [welcomeWanted, setWelcomeWanted] = useState(() => fresh && !flags.firstDuoWelcomeSeen);
  const [welcomeOpen, setWelcomeOpen] = useState(false);
  // It waits for a sheet opened first, rather than landing underneath it.
  const sheetOpen = settingsOpen || sheet !== null;
  useEffect(() => {
    if (!welcomeWanted || sheetOpen) return;
    const timer = window.setTimeout(() => setWelcomeOpen(true), reduce ? 0 : WELCOME_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [welcomeWanted, sheetOpen, reduce]);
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

  const experience = useMemo(
    () => getRecommendedDuoExperience(viewer, profile, duo, clock),
    [viewer, profile, duo, clock],
  );
  const reasons = useMemo(() => roomReasons(viewer, profile), [viewer, profile]);
  const { rooms, hidden } = visibleRooms(duo);
  const [resume] = resumeItems(duo, partner.name, player.playing && player.trackId !== null);
  const incoming = pendingInvitation(duo);
  const sent = [...duo.invitations].reverse().find((inv) => inv.from === "me") ?? null;
  const typing = app.isPartnerTyping(duo.id);
  const unreadFromThem = duo.conversation.unread;
  const savedPlan = duo.runs.find(
    (run): run is FirstHangoutRun => run.id === duo.savedPlanRunId && run.kind === "first_hangout",
  );

  const open: OpenExperience = (room, activity, from) => {
    if (room === "moments") {
      navigate(duoMomentsPath(duo.id), { state: CAN_GO_BACK });
      return;
    }
    openRoom(room, from, activity ? duoActivityPath(duo.id, activity) : duoRoomPath(duo.id, room));
  };
  const openChat = () => navigate(duoChatPath(duo.id), { state: CAN_GO_BACK });

  const invite = (room: DuoRoomId, activity: ActivityKind | null) => {
    setSheet(null);
    app.sendInvitation(duo.id, room, activity).then(
      () => toast({ title: `Invited ${partner.name} to ${ROOMS[room].title}` }),
      (error: unknown) =>
        toast({
          title: isApiError(error) && error.code === "invitation_waiting"
            ? `${partner.name} already invited you there`
            : "Couldn't send that invitation",
          description: isApiError(error) && error.code === "invitation_waiting" ? undefined : describeError(error),
        }),
    );
  };

  // Seeing an invitation tells the other person it arrived ("Waiting for you…").
  const incomingId = incoming?.id;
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

  let index = 0;
  const reveal = (children: ReactNode) => (
    <motion.div custom={index++} variants={SECTION} initial={reduce || fromMatch ? false : "hidden"} animate="show">
      {children}
    </motion.div>
  );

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

      <DuoHero
        partner={partner}
        me={me}
        signals={signals}
        presence={presence}
        arrived={fromMatch}
        onViewProfile={() => openView("profile")}
      />

      {loading ? (
        <DuoSkeleton />
      ) : (
        <main className="mx-auto max-w-md">
          <IncomingInvitation
            invitation={incoming}
            partner={partner}
            onJoin={(invitation) => {
              void answer(invitation.id, true);
              open(invitation.room, invitation.activity, null);
            }}
            onLater={(invitation) => {
              void answer(invitation.id, false);
              toast({ title: "No rush", description: `${partner.name} will see you'll join another time.` });
            }}
          />
          <SentInvitation
            invitation={sent}
            partner={partner}
            now={clock}
            onGo={(invitation) => open(invitation.room, invitation.activity, null)}
          />
          {resume && reveal(<ResumeCard item={resume} onOpen={open} />)}
          {savedPlan && reveal(<SavedPlan run={savedPlan} partnerName={partner.name} />)}

          {reveal(
            <DuoSection title="Do something together." subtitle={duoMoodLine(duo)}>
              {fresh ? (
                <StarterPicks recommended={experience.room} onOpen={open} />
              ) : (
                <FeaturedExperience experience={experience} onOpen={open} />
              )}
            </DuoSection>,
          )}

          {reveal(
            <DuoSection
              title="Explore your Duo"
              action={
                <button
                  type="button"
                  onClick={() => setSheet("browse")}
                  className="min-h-11 shrink-0 text-xs font-semibold text-primary-ink"
                >
                  See all
                </button>
              }
            >
              <RoomRail rooms={rooms} reasons={reasons} partnerRoom={presence.state === "in_activity" && !presence.reconnecting ? presence.room : null} onOpen={open} />
              {hidden > 0 && (
                <p className="mt-1 text-xs text-muted-foreground">
                  More rooms open up as you go.{" "}
                  <button type="button" onClick={() => setSheet("browse")} className="font-semibold text-primary-ink">
                    See all experiences
                  </button>
                </p>
              )}
              <button
                type="button"
                onClick={() => setSheet("invite")}
                className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-full text-sm font-semibold text-foreground/80 ring-1 ring-border transition hover:bg-card"
              >
                <Send className="h-4 w-4" aria-hidden /> Invite {partner.name} to something
              </button>
            </DuoSection>,
          )}

          {reveal(
            <DuoSection title="Your conversation">
              <ConversationPreview
                duo={duo}
                partner={partner}
                typing={typing}
                unread={unreadFromThem}
                onOpen={openChat}
              />
            </DuoSection>,
          )}

          {reveal(
            <DuoSection title="Your moments">
              <MomentsWall
                moments={duo.moments}
                seenAt={seenAt}
                onOpen={setMoment}
                onViewAll={() => navigate(duoMomentsPath(duo.id), { state: CAN_GO_BACK })}
              />
            </DuoSection>,
          )}

          {reveal(
            <footer className="mt-10 flex flex-col items-center gap-1 text-center">
              <button
                type="button"
                onClick={() => navigate(ROUTES.discover)}
                className="inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold text-foreground/75 ring-1 ring-border transition hover:bg-card"
              >
                <Compass className="h-4 w-4" aria-hidden /> Back to Discover
              </button>
              <p className="mt-2 text-[0.7rem] text-muted-foreground">
                Matched {formatShortDate(duo.createdAt)} · Only you two can see this Duo
              </p>
            </footer>,
          )}
        </main>
      )}

      <DuoSettingsSheet
        open={settingsOpen}
        name={partner.name}
        muted={duo.muted}
        onClose={() => setSettingsOpen(false)}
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

      <ExperiencesSheet
        mode={sheet}
        partnerName={partner.name}
        onClose={() => setSheet(null)}
        onOpen={(room, activity) => {
          setSheet(null);
          open(room, activity, null);
        }}
        onInvite={invite}
      />

      <MomentDetailSheet
        moment={moment}
        onClose={() => setMoment(null)}
        onRevisit={(item) => {
          setMoment(null);
          open(item.room, null, null);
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

/** A first-hangout plan pinned with "Save this moment". */
function SavedPlan({ run, partnerName }: { run: FirstHangoutRun; partnerName: string }) {
  if (!run.mine || !run.theirs) return null;
  const highlights = planHighlights(hangoutOverlap(run.mine, run.theirs));
  if (highlights.length === 0) return null;
  return (
    <section className="mx-4 mt-3 flex items-center gap-3 rounded-[1.4rem] bg-card/85 p-3.5 ring-1 ring-gold/25">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gold/15 text-gold">
        <CalendarHeart className="h-[1.1rem] w-[1.1rem]" aria-hidden />
      </span>
      <span className="min-w-0">
        <span className="block text-[0.64rem] font-semibold uppercase tracking-wider text-muted-foreground">
          Your plan with {partnerName}
        </span>
        <span className="block truncate font-display text-[1.05rem]">{highlights.join(" · ")}</span>
      </span>
    </section>
  );
}

function DuoSkeleton() {
  return (
    <div className="mx-auto max-w-md px-4" role="status" aria-label="Loading your Duo">
      <Skeleton className="mt-8 h-5 w-48 rounded-full" />
      <Skeleton className="mt-3 h-48 w-full rounded-[1.6rem]" />
      <Skeleton className="mt-8 h-5 w-40 rounded-full" />
      <div className="mt-3 flex gap-2.5">
        <Skeleton className="h-40 w-36 rounded-[1.4rem]" />
        <Skeleton className="h-40 w-36 rounded-[1.4rem]" />
      </div>
    </div>
  );
}
