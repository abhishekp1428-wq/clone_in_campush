import { motion, useReducedMotion } from "framer-motion";
import { lazy, Suspense, useEffect, useState, type ComponentType } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { duoChatPath, duoPath, duoRoomPath } from "@/app/routes";
import { AfterDarkOff } from "@/components/duo/activities/AfterDarkOff";
import { unseenFinish } from "@/components/duo/activities/finishSeen";
import { RunOpening } from "@/components/duo/activities/gameParts";
import type { ActivityScreenProps } from "@/components/duo/activities/types";
import { useDuoContext } from "@/components/duo/duoContext";
import { GameCover } from "@/components/duo/games/GameCover";
import { GameLoading, GameShell } from "@/components/duo/games/GameShell";
import { ACTIVITIES, isActivityKind } from "@/config/activities";
import { deckOf } from "@/data/decks";
import { CAN_GO_BACK, useBackNavigation } from "@/hooks/useBackNavigation";
import { useDeck } from "@/hooks/useDeck";
import { useRoomPresence } from "@/hooks/useRoomPresence";
import { useSendInvitation } from "@/hooks/useSendInvitation";
import { afterDarkOn, isAfterDark } from "@/lib/duo";
import { isGame, openRun } from "@/lib/games/catalogue";
import { GAME_IN } from "@/lib/motion";
import { isRecord } from "@/lib/parse";
import { cn } from "@/lib/utils";
import { useApp } from "@/state/useApp";
import type { ActivityKind, Duo } from "@/types";
import { RoomLoading } from "./DuoRoom";

type Screen = ComponentType<ActivityScreenProps>;

/** The error's two ways on, as pills a thumb finds. */
const PILL = "inline-flex min-h-11 max-w-full items-center justify-center rounded-full px-5 font-title text-[0.969rem]";

/**
 * Activity kind → how its screen's code arrives. A new activity only needs an
 * entry here (and in config). A game without its screen yet still has a
 * cover; Play on it says it can't open.
 */
const LOADERS: Readonly<Partial<Record<ActivityKind, () => Promise<{ default: Screen }>>>> = {
  this_or_that: () => import("@/components/duo/activities/ThisOrThat").then((m) => ({ default: m.ThisOrThat })),
  would_you_rather: () =>
    import("@/components/duo/activities/WouldYouRather").then((m) => ({ default: m.WouldYouRather })),
  guess_me: () => import("@/components/duo/activities/GuessMe").then((m) => ({ default: m.GuessMe })),
  our_questions: () =>
    import("@/components/duo/activities/WrittenAnswer").then((m) => ({ default: m.OurQuestions })),
  campus_memory: () =>
    import("@/components/duo/activities/WrittenAnswer").then((m) => ({ default: m.CampusMemory })),
  first_hangout: () =>
    import("@/components/duo/activities/FirstHangout").then((m) => ({ default: m.FirstHangout })),
  song_swap: () => import("@/components/duo/activities/SongSwap").then((m) => ({ default: m.SongSwap })),
  movie_pick: () => import("@/components/duo/rooms/movie/MovieRoom").then((m) => ({ default: m.MovieRoom })),
  who_more_likely: () => import("@/components/duo/activities/LikelyGame").then((m) => ({ default: m.LikelyGame })),
  never_have_i_ever: () => import("@/components/duo/activities/NeverGame").then((m) => ({ default: m.NeverGame })),
  name_place_animal_thing: () =>
    import("@/components/duo/activities/NameGame").then((m) => ({ default: m.NameGame })),
  book_cricket: () => import("@/components/duo/activities/BookCricket").then((m) => ({ default: m.BookCricket })),
  tic_tac_toe: () => import("@/components/duo/activities/TicTacToe").then((m) => ({ default: m.TicTacToe })),
  dots_and_boxes: () => import("@/components/duo/activities/DotsAndBoxes").then((m) => ({ default: m.DotsAndBoxes })),
  petals: () => import("@/components/duo/activities/Petals").then((m) => ({ default: m.Petals })),
  rough_sketch: () => import("@/components/duo/activities/RoughSketch").then((m) => ({ default: m.RoughSketch })),
  who_more_likely_after_dark: () =>
    import("@/components/duo/activities/LikelyGame").then((m) => ({ default: m.LikelyAfterDarkGame })),
  never_have_i_ever_after_dark: () =>
    import("@/components/duo/activities/NeverGame").then((m) => ({ default: m.NeverAfterDarkGame })),
  truth_or_dare: () => import("@/components/duo/activities/TruthOrDare").then((m) => ({ default: m.TruthOrDare })),
  swim_team: () => import("@/components/duo/activities/SwimTeam").then((m) => ({ default: m.SwimTeam })),
  chess: () => import("@/components/duo/activities/Chess").then((m) => ({ default: m.Chess })),
  ludo: () => import("@/components/duo/activities/Ludo").then((m) => ({ default: m.Ludo })),
  quiz_battle: () => import("@/components/duo/activities/QuizBattle").then((m) => ({ default: m.QuizBattle })),
  word_battle: () => import("@/components/duo/activities/WordBattle").then((m) => ({ default: m.WordBattle })),
};

/** Activity kind → screen, its code fetched the first time it's shown (or warmed by its cover). */
const SCREENS: Readonly<Partial<Record<ActivityKind, Screen>>> = Object.fromEntries(
  Object.entries(LOADERS).map(([kind, load]) => [kind, lazy(load)]),
);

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
  const { clock } = useApp();
  const reduce = useReducedMotion();
  const navigate = useNavigate();
  const location = useLocation();
  const back = useBackNavigation(duoPath(duo.id));
  const kind = isActivityKind(activity) ? activity : null;
  const game = kind !== null && isGame(kind);
  // Where a game deals from a question deck, the deck starts coming with the cover.
  const deck = useDeck(kind === null ? null : deckOf(kind));
  // An After dark game while either of you has it off: neither plays nor names it.
  const off = kind !== null && isAfterDark(kind) && !afterDarkOn(duo);
  // In a game, the other person sees which one ("Kavya's in Book Cricket"), cover included.
  useRoomPresence(duo.id, kind ? ACTIVITIES[kind].room : null, game && !off ? kind : null);
  // A game's code starts coming while its cover is read, so Start rarely waits for it.
  useEffect(() => {
    if (game) void LOADERS[kind]?.().catch(() => undefined);
  }, [game, kind]);

  // `launched` let this page skip its entrance as it mounted, its drawing
  // lifting in from a row. Then it's spent, as Games spends its own: left in
  // this history entry, Forward (or a reload) back here would skip the
  // entrance with nothing landing.
  useEffect(() => {
    if (!isRecord(location.state) || location.state.launched !== true) return;
    const { launched: _spent, ...rest } = location.state;
    navigate(location, { replace: true, state: rest });
  }, [location, navigate]);

  // Decided once, and then kept: the other person starting this game doesn't
  // pull you off its cover, nor off a finish you came back to.
  const [chosen, setChosen] = useState<Stage | null>(() => opening(duo, kind, contentLoading));
  const auto = chosen === null ? opening(duo, kind, contentLoading) : null;
  if (chosen === null && auto !== null) setChosen(auto);
  const stage = chosen ?? auto;
  const [playedFromCover, setPlayedFromCover] = useState(false);
  const invite = useSendInvitation(duo.id, partner.name);

  const state = isRecord(location.state) ? location.state : {};
  // The conversation replaces the activity in history, so "back" from it returns
  // to wherever the activity would have returned to (normally the Duo).
  const talk = () =>
    navigate(duoChatPath(duo.id), {
      replace: true,
      state: state.canGoBack ? CAN_GO_BACK : undefined,
    });

  // A link to a game this copy of the app doesn't know (most likely one added
  // since it loaded): said plainly, on a game's page. Trying again loads the
  // app afresh, which may know it.
  const unknown = (
    <GameShell
      title={kind ? ACTIVITIES[kind].title : "Game"}
      kind={kind ?? undefined}
      partner={partner}
      presence={presence}
      onClose={back}
    >
      <div role="alert" className="m-auto w-full px-6 py-10 text-center">
        <p className="font-title text-[1.125rem] leading-[1.3]">Couldn't open this game.</p>
        <p className="mt-1.5 text-[0.9375rem] leading-[1.45] text-muted-foreground">Nothing in your Duo was lost.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2.5">
          <button type="button" onClick={() => window.location.reload()} className={cn(PILL, "bg-primary text-ink")}>
            Try again
          </button>
          <button
            type="button"
            onClick={back}
            className={cn(PILL, "text-foreground ring-[1.5px] ring-inset ring-border")}
          >
            Back to your Duo
          </button>
        </div>
      </div>
    </GameShell>
  );

  if (!kind) return unknown;
  const info = ACTIVITIES[kind];
  if (off) {
    return (
      <GameShell title="After dark" partner={partner} presence={presence} onClose={back}>
        <AfterDarkOff onBack={() => navigate(duoRoomPath(duo.id, "games"))} />
      </GameShell>
    );
  }
  // A game opens on its own page, ruled lines drawing while it comes. The rest
  // (talk and hang-out activities) are still their room's screens, so they
  // wait in their room's colours.
  const arriving = game ? (
    <GameShell title={info.title} kind={kind} partner={partner} presence={presence} onClose={back}>
      <GameLoading label="Opening the game…" />
    </GameShell>
  ) : (
    <RoomLoading room={info.room} onClose={back} />
  );

  if (stage === null) return arriving;

  if (stage.name === "cover") {
    return (
      <GameCover
        kind={kind}
        duo={duo}
        partner={partner}
        presence={presence}
        now={clock}
        onPlay={() => {
          setPlayedFromCover(true);
          setChosen(PLAY);
        }}
        onInvite={() => invite(info.room, kind)}
        onClose={back}
        closeLabel={state.canGoBack === true && state.from === "games" ? "Back to games" : "Back to your Duo"}
      />
    );
  }

  const Screen = SCREENS[kind];
  if (!Screen) return unknown;
  // Past the cover the questions' words are needed: the layout is the game's own
  // while they arrive, and an offline phone is told so, plainly, with a way to retry.
  if (!deck.ready) {
    return (
      <GameShell title={info.title} kind={kind} partner={partner} presence={presence} onClose={back}>
        <RunOpening error={deck.failed ? "Couldn't load the questions." : null} limit={null} onRetry={deck.retry} />
      </GameShell>
    );
  }
  const screen = (
    <Suspense fallback={arriving}>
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
        // Rematch from a finish you came back to goes on to the cover, and the next game starts there.
        unseen={stage.name === "finish" ? { runId: stage.runId, onAgain: () => setChosen(COVER) } : undefined}
      />
    </Suspense>
  );
  // From the cover, the game comes in over it rather than cutting. (A finish
  // you haven't seen is never lifted into, so its page has its own entrance.)
  return playedFromCover ? (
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
