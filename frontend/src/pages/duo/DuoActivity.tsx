import { motion, useReducedMotion } from "framer-motion";
import { lazy, Suspense, useRef, useState, type ComponentType } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { duoChatPath, duoPath } from "@/app/routes";
import { ActivityShell } from "@/components/duo/activities/ActivityShell";
import { unseenFinish } from "@/components/duo/activities/finishSeen";
import type { ActivityScreenProps } from "@/components/duo/activities/types";
import { useDuoContext } from "@/components/duo/duoContext";
import { GameCover } from "@/components/duo/games/GameCover";
import { GameLoading, GameShell } from "@/components/duo/games/GameShell";
import { useToast } from "@/components/ui/use-toast";
import { ACTIVITIES, isActivityKind } from "@/config/activities";
import { CAN_GO_BACK, useBackNavigation } from "@/hooks/useBackNavigation";
import { useRoomPresence } from "@/hooks/useRoomPresence";
import { isGame, openRun } from "@/lib/games/catalogue";
import { GAME_IN } from "@/lib/motion";
import { isRecord } from "@/lib/parse";
import { describeError, isApiError } from "@/services/api";
import { useApp } from "@/state/useApp";
import type { ActivityKind, Duo } from "@/types";
import { RoomLoading } from "./DuoRoom";

const ThisOrThat = lazy(() =>
  import("@/components/duo/activities/ChoiceGame").then((m) => ({ default: m.ThisOrThat })),
);
const WouldYouRather = lazy(() =>
  import("@/components/duo/activities/ChoiceGame").then((m) => ({ default: m.WouldYouRather })),
);
const TwoTruths = lazy(() =>
  import("@/components/duo/activities/TwoTruths").then((m) => ({ default: m.TwoTruths })),
);
const GuessMe = lazy(() =>
  import("@/components/duo/activities/GuessMe").then((m) => ({ default: m.GuessMe })),
);
const OurQuestions = lazy(() =>
  import("@/components/duo/activities/WrittenAnswer").then((m) => ({ default: m.OurQuestions })),
);
const CampusMemory = lazy(() =>
  import("@/components/duo/activities/WrittenAnswer").then((m) => ({ default: m.CampusMemory })),
);
const FirstHangout = lazy(() =>
  import("@/components/duo/activities/FirstHangout").then((m) => ({ default: m.FirstHangout })),
);
const CampusBingo = lazy(() =>
  import("@/components/duo/activities/CampusBingo").then((m) => ({ default: m.CampusBingo })),
);
const SongSwap = lazy(() =>
  import("@/components/duo/activities/SongSwap").then((m) => ({ default: m.SongSwap })),
);
const WhoMoreLikely = lazy(() =>
  import("@/components/duo/activities/LikelyGame").then((m) => ({ default: m.LikelyGame })),
);
const NeverHaveIEver = lazy(() =>
  import("@/components/duo/activities/NeverGame").then((m) => ({ default: m.NeverGame })),
);
const StonePaperScissors = lazy(() =>
  import("@/components/duo/activities/StonePaperScissors").then((m) => ({ default: m.StonePaperScissors })),
);
const NamePlaceAnimalThing = lazy(() =>
  import("@/components/duo/activities/NameGame").then((m) => ({ default: m.NameGame })),
);
const MovieRoom = lazy(() =>
  import("@/components/duo/rooms/movie/MovieRoom").then((m) => ({ default: m.MovieRoom })),
);
const BookCricket = lazy(() =>
  import("@/components/duo/activities/BookCricket").then((m) => ({ default: m.BookCricket })),
);

/**
 * Activity kind → screen. A new activity only needs an entry here (and in
 * config). A game without its screen yet still has a cover; Play on it says it
 * can't open.
 */
const SCREENS: Readonly<Partial<Record<ActivityKind, ComponentType<ActivityScreenProps>>>> = {
  this_or_that: ThisOrThat,
  would_you_rather: WouldYouRather,
  two_truths: TwoTruths,
  guess_me: GuessMe,
  our_questions: OurQuestions,
  campus_memory: CampusMemory,
  first_hangout: FirstHangout,
  campus_bingo: CampusBingo,
  song_swap: SongSwap,
  movie_pick: MovieRoom,
  who_more_likely: WhoMoreLikely,
  never_have_i_ever: NeverHaveIEver,
  stone_paper_scissors: StonePaperScissors,
  name_place_animal_thing: NamePlaceAnimalThing,
  book_cricket: BookCricket,
};

/** Where a game is: its cover, being played, or the finish of a run this device hasn't seen finish. */
type Stage = { name: "cover" } | { name: "play" } | { name: "finish"; runId: string };

const COVER: Stage = { name: "cover" };
const PLAY: Stage = { name: "play" };

/**
 * How a game opens, once the Duo's games have arrived (null before): straight
 * back in if it's under way; on the finish of its latest run if that finished
 * without this device showing it (Ruling 31); otherwise on its cover. What
 * isn't a game opens straight in.
 */
function opening(duo: Duo, kind: ActivityKind | null, contentLoading: boolean): Stage | null {
  if (kind === null || !isGame(kind)) return PLAY;
  if (contentLoading) return null;
  if (openRun(duo, kind)) return PLAY;
  const unseen = unseenFinish(duo, kind);
  return unseen ? { name: "finish", runId: unseen.id } : COVER;
}

/**
 * A game (or activity) at /duo/:id/play/:activity. Each one is its own page:
 * going from one game straight to another starts the next on its own cover,
 * with nothing carried over from the last.
 */
export default function DuoActivity() {
  const { activity } = useParams();
  return <ActivityPage key={activity ?? ""} activity={activity} />;
}

function ActivityPage({ activity }: { activity: string | undefined }) {
  const { duo, profile, viewer, partner, me, presence, contentLoading } = useDuoContext();
  const { sendInvitation } = useApp();
  const { toast } = useToast();
  const reduce = useReducedMotion();
  const navigate = useNavigate();
  const location = useLocation();
  const back = useBackNavigation(duoPath(duo.id));
  const kind = isActivityKind(activity) ? activity : null;
  const game = kind !== null && isGame(kind);
  // In a game, the other person sees which one ("Kavya's in Book Cricket"), cover included.
  useRoomPresence(duo.id, kind ? ACTIVITIES[kind].room : null, game ? kind : null);

  // Decided once, and then kept: the other person starting this game doesn't
  // pull you off its cover, nor off a finish you came back to.
  const [chosen, setChosen] = useState<Stage | null>(() => opening(duo, kind, contentLoading));
  const auto = chosen === null ? opening(duo, kind, contentLoading) : null;
  if (chosen === null && auto !== null) setChosen(auto);
  const stage = chosen ?? auto;
  const [playedFromCover, setPlayedFromCover] = useState(false);
  const inviting = useRef(false);

  const state = isRecord(location.state) ? location.state : {};
  // The conversation replaces the activity in history, so "back" from it returns
  // to wherever the activity would have returned to (normally the Duo).
  const talk = () =>
    navigate(duoChatPath(duo.id), {
      replace: true,
      state: state.canGoBack ? CAN_GO_BACK : undefined,
    });

  const unknown = (
    <ActivityShell title="Activity" onClose={back}>
      <div className="m-auto text-center">
        <p className="font-display text-2xl">Couldn't open this activity.</p>
        <button
          type="button"
          onClick={back}
          className="mt-6 min-h-12 rounded-full bg-paper px-6 text-sm font-semibold text-ink"
        >
          Back to your Duo
        </button>
      </div>
    </ActivityShell>
  );

  if (!kind) return unknown;
  const info = ACTIVITIES[kind];

  if (stage === null) {
    return (
      <GameShell title={info.title} kind={kind} partner={partner} presence={presence} onClose={back}>
        <GameLoading label="Opening the game…" />
      </GameShell>
    );
  }

  if (stage.name === "cover") {
    const invite = () => {
      if (inviting.current) return;
      inviting.current = true;
      sendInvitation(duo.id, info.room, kind)
        .then(
          () => toast({ title: `Invited ${partner.name} to ${info.title}` }),
          (error: unknown) => {
            const waiting = isApiError(error) && error.code === "invitation_waiting";
            toast({
              title: waiting ? `${partner.name} already invited you there` : "Couldn't send that invitation",
              description: waiting ? undefined : describeError(error),
            });
          },
        )
        .finally(() => {
          inviting.current = false;
        });
    };
    return (
      <GameCover
        kind={kind}
        duo={duo}
        partner={partner}
        presence={presence}
        onPlay={() => {
          setPlayedFromCover(true);
          setChosen(PLAY);
        }}
        onInvite={invite}
        onClose={back}
        closeLabel={state.canGoBack === true && state.from === "games" ? "Back to games" : "Back to your Duo"}
      />
    );
  }

  const Screen = SCREENS[kind];
  if (!Screen) return unknown;
  const screen = (
    <Suspense fallback={<RoomLoading room={info.room} onClose={back} />}>
      <Screen
        duo={duo}
        profile={profile}
        viewer={viewer}
        partner={partner}
        me={me}
        presence={presence}
        // Here with you now: in this very game, or (for the rest) in its room.
        live={presence.state === "in_activity" && (game ? presence.activity === kind : presence.room === info.room)}
        onClose={back}
        onTalk={talk}
        // Play again from a finish you came back to goes on to the cover, and the next game starts there.
        unseen={stage.name === "finish" ? { runId: stage.runId, onAgain: () => setChosen(COVER) } : undefined}
      />
    </Suspense>
  );
  // From the cover, the game comes in over it rather than cutting. So does a
  // finish opened from a Games row: the page skipped its own entrance for a
  // lift onto the cover, and there's no cover for it to land on.
  const fadeIn = playedFromCover || (stage.name === "finish" && state.launched === true);
  return fadeIn ? (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: reduce ? GAME_IN.reducedDuration : GAME_IN.duration, ease: GAME_IN.ease }}
    >
      {screen}
    </motion.div>
  ) : (
    screen
  );
}
