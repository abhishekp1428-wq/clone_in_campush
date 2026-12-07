import { useReducedMotion } from "framer-motion";
import { ArrowLeft, Trophy } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { opensOnCover } from "@/components/duo/activities/finishSeen";
import { useLift } from "@/components/motion/LiftFrom";
import { ACTIVITIES } from "@/config/activities";
import { afterDarkOn, herePresence, latestRun } from "@/lib/duo";
import { tonightsGame } from "@/lib/duoRecommendations";
import { gameCatalogue, gameState, type CatalogueGroup } from "@/lib/games/catalogue";
import type { ContextTraits } from "@/lib/sharedContext";
import { cn } from "@/lib/utils";
import type { ActivityKind, Duo, DuoParticipant, DuoPresence } from "@/types";
import { BoardSheet } from "./BoardSheet";
import { ChitBowl } from "./ChitBowl";
import { GameRow } from "./GameRow";
import { GameLoading, HEADER_BUTTON } from "./GameShell";
import { GAME_MARKS } from "./marks";
import { TonightPage } from "./TonightPage";

/** Whether they're here, said first: then what that means for starting something. */
function presenceWords(presence: DuoPresence, name: string): { lead: string; rest: string; here: boolean } {
  if (presence.reconnecting) return { lead: "Reconnecting…", rest: "", here: false };
  const { line, live } = herePresence(presence, name);
  const lead = `${line}.`;
  switch (presence.state) {
    case "online":
      return { lead, rest: `Start anything and ${name} can join live.`, here: live };
    case "in_activity":
      return {
        lead,
        rest: presence.activity ? "Open it to play together." : `Start anything and ${name} can join live.`,
        here: live,
      };
    case "away":
      return { lead, rest: "Anything you start waits for their turn.", here: live };
    case "offline":
      return { lead, rest: "Start one and they'll play theirs whenever they're next here.", here: live };
  }
}

interface GamesIndexProps {
  duo: Duo;
  partner: DuoParticipant;
  presence: DuoPresence;
  /** The two of you, for tonight's pick and its reason. */
  viewer: ContextTraits | null;
  profile: ContextTraits;
  now: number;
  /** The Duo's games are still arriving: whose turn it is isn't known yet. */
  loading?: boolean;
  onBack: () => void;
  /**
   * Open a game. `lifted`: its drawing is on its way into the cover (captured
   * for the lift), so the cover's page needn't fade in.
   */
  onOpen: (kind: ActivityKind, lifted: boolean) => void;
}

/**
 * Games: whether they're here, your turns, one big page for tonight, then
 * every game by what it's for, each drawn as it looks mid-play, and a bowl of
 * chits for when you can't pick.
 */
export function GamesIndex({
  duo,
  partner,
  presence,
  viewer,
  profile,
  now,
  loading = false,
  onBack,
  onOpen,
}: GamesIndexProps) {
  const reduce = useReducedMotion();
  const lift = useLift();
  const [boardOpen, setBoardOpen] = useState(false);
  const groups = useMemo(() => gameCatalogue(duo, presence), [duo, presence]);
  const kinds = useMemo(() => groups.flatMap((group) => group.kinds), [groups]);
  const tonight = useMemo(
    () => tonightsGame(viewer, profile, duo, presence, now, partner.name),
    [viewer, profile, duo, presence, now, partner.name],
  );
  // Every game where the next move is yours, the latest first.
  const turns = useMemo(
    () =>
      kinds
        .filter((kind) => gameState(duo, kind, partner.name).tone === "turn")
        .sort((a, b) => (latestRun(duo, b)?.updatedAt ?? 0) - (latestRun(duo, a)?.updatedAt ?? 0)),
    [kinds, duo, partner.name],
  );
  const words = presenceWords(presence, partner.name);

  // A game opening on its cover takes its drawing with it. One under way opens
  // straight into play, and one with a finish you haven't seen opens on that
  // finish: neither has a cover for the drawing to land on, so it just opens.
  const open = (kind: ActivityKind, mark: HTMLElement | null) => {
    const lifting = reduce !== true && mark !== null && opensOnCover(duo, kind);
    if (lifting) lift.capture(mark);
    onOpen(kind, lifting);
  };

  return (
    <div className="mx-auto max-w-md pb-[max(2.5rem,env(safe-area-inset-bottom))]">
      <div className="flex min-h-[52px] items-center px-3.5 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <button type="button" onClick={onBack} aria-label="Back to your Duo" className={cn(HEADER_BUTTON, "ring-1 ring-border")}>
          <ArrowLeft className="h-[20px] w-[20px]" aria-hidden />
        </button>
        <button
          type="button"
          onClick={() => setBoardOpen(true)}
          className="ml-auto flex min-h-11 items-center gap-1.5 rounded-full px-4 font-title text-[0.9375rem] ring-1 ring-border tap"
        >
          <Trophy className="h-4 w-4" aria-hidden />
          Board
        </button>
      </div>
      <BoardSheet open={boardOpen} duoId={duo.id} afterDark={afterDarkOn(duo)} onClose={() => setBoardOpen(false)} />

      <h1 className="mx-5 mt-1.5 font-display text-[min(2.4rem,52px)] leading-none">Games</h1>
      <p className="mx-5 mt-3 flex items-baseline gap-2 text-[0.9375rem] leading-[1.4] text-muted-foreground" aria-live="polite">
        <span
          aria-hidden
          className={cn("h-2 w-2 shrink-0 translate-y-[-1px] rounded-full", words.here ? "bg-success" : "bg-muted-foreground")}
        />
        <span>
          <b className="font-semibold text-foreground">{words.lead}</b>
          {words.rest && ` ${words.rest}`}
        </span>
      </p>

      {loading ? (
        <GameLoading label="Opening the games…" />
      ) : (
        <>
          {turns.length > 0 && <YourTurns kinds={turns} onPlay={(kind) => open(kind, null)} />}
          <TonightPage kind={tonight.kind} reason={tonight.reason} onPlay={open} />
          {groups.map((entry) => (
            <Group key={entry.group.id} entry={entry} duo={duo} partner={partner} presence={presence} onOpen={open} />
          ))}
          <ChitBowl kinds={kinds} onPick={(kind) => open(kind, null)} />
          <p className="mx-5 mt-10 text-center text-[0.8125rem] text-muted-foreground">
            Nothing to win here but bragging rights
          </p>
        </>
      )}
    </div>
  );
}

/** Your move, game by game, one tap from playing. */
function YourTurns({ kinds, onPlay }: { kinds: readonly ActivityKind[]; onPlay: (kind: ActivityKind) => void }) {
  return (
    <ul role="list" aria-label="Your turns" className="mx-5 mt-4">
      {kinds.map((kind) => (
        <TurnLine key={kind} kind={kind} onPlay={onPlay} />
      ))}
    </ul>
  );
}

function TurnLine({ kind, onPlay }: { kind: ActivityKind; onPlay: (kind: ActivityKind) => void }) {
  const lineId = useId();
  const Mark = GAME_MARKS[kind];
  return (
    <li className="flex min-h-14 items-center gap-3 border-t border-border text-[0.9375rem] last:border-b">
      <span className="block h-9 w-9 shrink-0 -rotate-3 overflow-hidden rounded-[4px]">
        <Mark className="block h-full w-full" />
      </span>
      <span id={lineId} className="min-w-0 flex-1 leading-[1.3]">
        {ACTIVITIES[kind].title} · your move
      </span>
      <button
        type="button"
        onClick={() => onPlay(kind)}
        aria-describedby={lineId}
        className="inline-flex min-h-11 min-w-11 items-center justify-center px-1 font-bold text-primary-ink"
      >
        Play
      </button>
    </li>
  );
}

function Group({
  entry,
  duo,
  partner,
  presence,
  onOpen,
}: {
  entry: CatalogueGroup;
  duo: Duo;
  partner: DuoParticipant;
  presence: DuoPresence;
  onOpen: (kind: ActivityKind, mark: HTMLElement | null) => void;
}) {
  const headingId = useId();
  const { group, kinds } = entry;
  return (
    <section aria-labelledby={headingId} className="mt-[30px]">
      <div className="mx-5 mb-1.5 flex items-baseline justify-between gap-2.5">
        <h2 id={headingId} className="font-shout text-[1.45rem] leading-[1.05] text-gold-ink">
          {group.title}
        </h2>
        <span className="text-[0.844rem] text-muted-foreground">
          {kinds.length}
          <span className="sr-only"> games</span>
        </span>
      </div>
      <ul role="list" aria-label={group.title} className="px-5">
        {kinds.map((kind) => (
          <GameRow key={kind} kind={kind} duo={duo} partnerName={partner.name} presence={presence} onOpen={onOpen} />
        ))}
      </ul>
    </section>
  );
}
