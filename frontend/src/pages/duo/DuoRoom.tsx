import { lazy, Suspense, type ComponentType } from "react";
import { Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { duoActivityPath, duoChatPath, duoMomentsPath, duoPath } from "@/app/routes";
import { ActivityShell } from "@/components/duo/activities/ActivityShell";
import type { ActivityScreenProps } from "@/components/duo/activities/types";
import { useDuoContext } from "@/components/duo/duoContext";
import { isRoomId, ROOMS } from "@/config/rooms";
import { CAN_GO_BACK, useBackNavigation } from "@/hooks/useBackNavigation";
import { useRoomPresence } from "@/hooks/useRoomPresence";
import { isRecord } from "@/lib/parse";
import type { ActivityKind, DuoRoomId } from "@/types";

export type RoomScreenProps = ActivityScreenProps & {
  onOpenActivity: (kind: ActivityKind, from: HTMLElement | null) => void;
};

// Rooms load when they're opened, not before: the Music and Movie rooms carry
// their own players and artwork.
const MusicRoom = lazy(() =>
  import("@/components/duo/rooms/music/MusicRoom").then((m) => ({ default: m.MusicRoom })),
);
const MovieRoom = lazy(() =>
  import("@/components/duo/rooms/movie/MovieRoom").then((m) => ({ default: m.MovieRoom })),
);
const GamesRoom = lazy(() =>
  import("@/components/duo/rooms/GamesRoom").then((m) => ({ default: m.GamesRoom })),
);
const CampusRoom = lazy(() =>
  import("@/components/duo/rooms/CampusRoom").then((m) => ({ default: m.CampusRoom })),
);
const OurQuestions = lazy(() =>
  import("@/components/duo/activities/WrittenAnswer").then((m) => ({ default: m.OurQuestions })),
);
const FirstHangout = lazy(() =>
  import("@/components/duo/activities/FirstHangout").then((m) => ({ default: m.FirstHangout })),
);

/** Room → screen. A new room needs an entry here and in config/rooms.ts. */
const SCREENS: Readonly<Record<Exclude<DuoRoomId, "moments">, ComponentType<RoomScreenProps>>> = {
  music: MusicRoom,
  movie: MovieRoom,
  games: GamesRoom,
  questions: OurQuestions,
  hangout: FirstHangout,
  campus: CampusRoom,
};

export default function DuoRoom() {
  const { room } = useParams();
  const { duo, profile, viewer, partner, me, presence, openRoom } = useDuoContext();
  const navigate = useNavigate();
  const location = useLocation();
  const back = useBackNavigation(duoPath(duo.id));
  useRoomPresence(duo.id, isRoomId(room) && room !== "moments" ? room : null);

  // The conversation replaces the room in history, so "back" from it returns to
  // wherever the room would have returned to (normally the Duo).
  const talk = () =>
    navigate(duoChatPath(duo.id), {
      replace: true,
      state: isRecord(location.state) && location.state.canGoBack ? CAN_GO_BACK : undefined,
    });

  if (!isRoomId(room)) {
    return (
      <ActivityShell title="Room" onClose={back}>
        <div className="m-auto text-center">
          <p className="font-display text-2xl">Couldn't open this room.</p>
          <button
            type="button"
            onClick={back}
            className="mt-6 min-h-12 rounded-full bg-white px-6 text-sm font-semibold text-foreground"
          >
            Back to your Duo
          </button>
        </div>
      </ActivityShell>
    );
  }

  if (room === "moments") return <Navigate to={duoMomentsPath(duo.id)} replace />;

  const Screen = SCREENS[room];
  const props: RoomScreenProps = {
    duo,
    profile,
    viewer,
    partner,
    me,
    presence,
    live: presence.state === "in_activity" && presence.room === room,
    onClose: back,
    onTalk: talk,
    onOpenActivity: (kind, from) => openRoom(room, from, duoActivityPath(duo.id, kind)),
  };
  return (
    <Suspense fallback={<RoomLoading room={room} onClose={back} />}>
      <Screen {...props} />
    </Suspense>
  );
}

/** While a room's code arrives: its colours, its name, nothing jarring. */
export function RoomLoading({ room, onClose }: { room: DuoRoomId; onClose: () => void }) {
  return (
    <ActivityShell title={ROOMS[room].title} room={room} exit="back" onClose={onClose}>
      <div className="m-auto flex flex-col items-center gap-3" role="status" aria-label="Opening the room">
        <span className="h-10 w-10 animate-spin rounded-full border-2 border-white/25 border-t-white" />
        <p className="text-sm text-white/60">{ROOMS[room].headline}</p>
      </div>
    </ActivityShell>
  );
}
