import { lazy, Suspense, type ComponentType } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { duoChatPath, duoPath } from "@/app/routes";
import { ActivityShell } from "@/components/duo/activities/ActivityShell";
import type { ActivityScreenProps } from "@/components/duo/activities/types";
import { useDuoContext } from "@/components/duo/duoContext";
import { ACTIVITIES, isActivityKind } from "@/config/activities";
import { CAN_GO_BACK, useBackNavigation } from "@/hooks/useBackNavigation";
import { useRoomPresence } from "@/hooks/useRoomPresence";
import { isRecord } from "@/lib/parse";
import type { ActivityKind } from "@/types";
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
const MovieRoom = lazy(() =>
  import("@/components/duo/rooms/movie/MovieRoom").then((m) => ({ default: m.MovieRoom })),
);

/** Activity kind → screen. A new activity only needs an entry here (and in config). */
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
};

export default function DuoActivity() {
  const { activity } = useParams();
  const { duo, profile, viewer, partner, me, presence } = useDuoContext();
  const navigate = useNavigate();
  const location = useLocation();
  const back = useBackNavigation(duoPath(duo.id));
  // The new games have no screen until theirs is built: they open as unknown.
  const kind = isActivityKind(activity) && SCREENS[activity] ? activity : null;
  useRoomPresence(duo.id, kind ? ACTIVITIES[kind].room : null);

  // The conversation replaces the activity in history, so "back" from it returns
  // to wherever the activity would have returned to (normally the Duo).
  const talk = () =>
    navigate(duoChatPath(duo.id), {
      replace: true,
      state: isRecord(location.state) && location.state.canGoBack ? CAN_GO_BACK : undefined,
    });

  if (!kind) {
    return (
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
  }

  const Screen = SCREENS[kind];
  if (!Screen) return null;
  return (
    <Suspense fallback={<RoomLoading room={ACTIVITIES[kind].room} onClose={back} />}>
      <Screen
        duo={duo}
        profile={profile}
        viewer={viewer}
        partner={partner}
        me={me}
        presence={presence}
        live={presence.state === "in_activity" && presence.room === ACTIVITIES[kind].room}
        onClose={back}
        onTalk={talk}
      />
    </Suspense>
  );
}
