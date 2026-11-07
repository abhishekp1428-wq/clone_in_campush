import { AnimatePresence, motion, useMotionValue } from "framer-motion";
import {
  ArrowRight,
  Captions,
  MessageCircle,
  Pause,
  Play,
  RefreshCw,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useDuoContext } from "@/components/duo/duoContext";
import { useToast } from "@/components/ui/use-toast";
import { useDuoEvents } from "@/hooks/useDuoEvents";
import { useScreening } from "@/hooks/useMediaPlayers";
import { whenSettled } from "@/lib/idle";
import { MOVIE_PICK_MAX_ROUNDS } from "@/data/duoActivities";
import { formatDuration, movieById } from "@/lib/media";
import { positionNow } from "@/lib/playback";
import { EASE_OUT_QUINT, SPRING } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { movieService, musicService } from "@/services";
import { describeError } from "@/services/api";
import { useApp } from "@/state/useApp";
import type { Movie, SceneReactionKind } from "@/types";
import {
  ActivityLoading,
  ActivityProblem,
  ActivityShell,
  Portrait,
  RevealCountdown,
  WaitingForPartner,
} from "../../activities/ActivityShell";
import type { ActivityScreenProps } from "../../activities/types";
import { useRun } from "../../activities/useRun";
import { TrackArt } from "../music/TrackArt";
import { Screening } from "./Screening";

const REACTIONS = ["😂", "❤️", "😮"] as const;
const FLOAT_MS = 1600;
/** "That scene…": what each choice says (the server keeps the key). */
const SCENE_CHOICES: readonly { label: string; reaction: SceneReactionKind }[] = [
  { label: "That was good", reaction: "good" },
  { label: "Didn't expect that", reaction: "unexpected" },
  { label: "I need to talk about this", reaction: "talk" },
];
/** How long the room's entrance takes; the score warms up after it (ms). */
const PREPARE_AFTER_MS = 900;

interface Float {
  id: number;
  emoji: string;
  mine: boolean;
}

/**
 * The Movie Room: pick something together, then watch it side by side. The
 * "screening" is an animated scene drawn locally with a synthesised score —
 * no streaming, nothing licensed. Play/pause is shared through the Duo.
 */
export function MovieRoom(props: ActivityScreenProps) {
  const { duo } = props;
  const movie = movieById(duo.movie.movieId);
  return movie ? <Watch {...props} movie={movie} /> : <PickTogether {...props} />;
}

// ------------------------------------------------------- "What should we watch?"

function PickTogether({ duo, partner, me, presence, live, onClose }: ActivityScreenProps) {
  const { nextMovieRound, chooseMovie } = useApp();
  const { run, error, limit, busy, answer, act, restart } = useRun(duo, "movie_pick");
  const [picked, setPicked] = useState<string | null>(null);
  // The round this screen locked a pick in and waits on; once both are in, the
  // countdown plays, then the round stays on screen.
  const [awaiting, setAwaiting] = useState<number | null>(null);
  const [shownRound, setShownRound] = useState<number | null>(null);

  const rounds = run?.rounds ?? [];
  const latestNumber = rounds.length;
  const latest = rounds[latestNumber - 1];
  // Their pick arrived for the round this screen is waiting on: count down, then both.
  const counting = awaiting !== null && rounds[awaiting - 1]?.theirs ? awaiting : null;

  const shell = (children: ReactNode) => (
    <ActivityShell
      title="Movie Room"
      room="movie"
      exit="back"
      partner={{ person: partner, presence }}
      onClose={onClose}
    >
      {children}
    </ActivityShell>
  );

  if (!run || !latest) {
    return <ActivityLoading title="Movie Room" room="movie" error={error} limit={limit} onRetry={restart} onClose={onClose} />;
  }

  if (counting !== null) {
    return shell(
      <div className="relative m-auto h-40 w-40">
        <RevealCountdown
          onDone={() => {
            setShownRound(counting);
            setAwaiting(null);
          }}
        />
      </div>,
    );
  }

  // Both picked the latest round: coming back to it, or just revealed.
  const revealedRound = latest.mine && latest.theirs ? latest : null;
  if (revealedRound && (shownRound === latestNumber || awaiting === null)) {
    const mine = movieById(revealedRound.mine);
    const theirs = movieById(revealedRound.theirs);
    const same = revealedRound.mine === revealedRound.theirs;
    const choose = (movieId: string) => {
      act((id) => chooseMovie(duo.id, id, movieId)).catch(() => undefined);
    };
    const again = () => {
      setPicked(null);
      setShownRound(null);
      act((id) => nextMovieRound(duo.id, id, latestNumber)).catch(() => undefined);
    };
    return shell(
      <div className="flex flex-1 flex-col">
        <motion.h1
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: EASE_OUT_QUINT }}
          className="mt-6 text-center font-display text-[1.7rem] leading-tight"
        >
          {same ? `You both picked ${mine?.title}.` : "You picked different movies."}
        </motion.h1>
        <p className="mt-1.5 text-center text-sm text-white/70">
          {same ? "Looks like we have a winner." : "Try another round, or choose together."}
        </p>
        <div className={cn("mt-6 gap-3", same ? "flex justify-center" : "grid grid-cols-2")}>
          {(same ? [mine] : [mine, theirs]).map((film, i) =>
            film ? (
              <motion.button
                key={film.id}
                type="button"
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...SPRING.soft, delay: 0.1 + i * 0.12 }}
                onClick={() => !same && !busy && choose(film.id)}
                className={cn(
                  "overflow-hidden rounded-2xl bg-white/8 p-2 text-left ring-1 ring-white/10",
                  same ? "w-40" : "",
                )}
              >
                <span className="block aspect-square w-full overflow-hidden rounded-xl">
                  <TrackArt art={film.poster} rounded="rounded-xl" />
                </span>
                <span className="mt-2 flex items-center gap-1.5 text-[0.75rem] uppercase tracking-wider text-white/55">
                  <Portrait
                    src={i === 0 ? me.photo : partner.photo}
                    label={i === 0 ? "You" : partner.name}
                    size={16}
                    className="ring-0"
                  />
                  {same ? "Both of you" : i === 0 ? "You chose" : `${partner.name} chose`}
                </span>
                <span className="mt-0.5 block truncate text-[0.9rem] font-semibold">{film.title}</span>
                {!same && <span className="block text-[0.77rem] text-white/60">Tap to watch this one</span>}
              </motion.button>
            ) : null,
          )}
        </div>
        <div className="mt-auto flex flex-col gap-2 pt-6">
          <ActivityProblem error={error} />
          {same ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => mine && choose(mine.id)}
              className="flex min-h-14 items-center justify-center gap-2 rounded-full bg-paper text-sm font-semibold text-ink tap"
            >
              Start watching <ArrowRight className="h-4 w-4" aria-hidden />
            </button>
          ) : latestNumber < MOVIE_PICK_MAX_ROUNDS ? (
            <button
              type="button"
              disabled={busy}
              onClick={again}
              className="flex min-h-14 items-center justify-center gap-2 rounded-full bg-paper text-sm font-semibold text-ink tap"
            >
              <RefreshCw className="h-4 w-4" aria-hidden /> Try another round
            </button>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            className="min-h-12 rounded-full text-sm font-semibold text-white/80 ring-1 ring-white/20 transition hover:bg-white/10"
          >
            Back to your Duo
          </button>
        </div>
      </div>,
    );
  }

  // Your pick is in; theirs isn't yet.
  if (latest.mine) {
    return shell(
      <WaitingForPartner partner={partner} live={live} lockedLabel="Your pick is in" onBack={onClose} />,
    );
  }

  const options = latest.optionIds;
  const lockIn = async () => {
    if (!picked || busy) return;
    setAwaiting(latestNumber);
    const next = await answer(`r${latestNumber}`, { type: "movie", movieId: picked });
    if (!next) setAwaiting(null);
  };

  return shell(
    <>
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: EASE_OUT_QUINT }}
        className="mt-5"
      >
        <h1 className="font-display text-[1.8rem] leading-tight">What should we watch?</h1>
        <p className="mt-1 text-sm text-white/65">
          {latest.partnerPicked
            ? `Pick separately. ${partner.name} has picked.`
            : live
              ? `Pick separately. ${partner.name} is choosing right now too.`
              : `Pick separately. ${partner.name} picks when they open it.`}
        </p>
      </motion.div>
      <ul className="mt-5 grid grid-cols-2 gap-3">
        {options.map((id, i) => {
          const film = movieById(id);
          if (!film) return null;
          return (
            <motion.li
              key={id}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...SPRING.card, delay: 0.05 * i }}
            >
              <button
                type="button"
                aria-pressed={picked === id}
                onClick={() => setPicked(id)}
                className={cn(
                  "w-full rounded-2xl p-2 text-left transition-colors",
                  picked === id ? "bg-paper text-ink shadow-xl" : "bg-white/8 hover:bg-white/12",
                )}
              >
                <span className="block aspect-square w-full overflow-hidden rounded-xl">
                  <TrackArt art={film.poster} rounded="rounded-xl" />
                </span>
                <span className="mt-1.5 block truncate text-[0.85rem] font-semibold">{film.title}</span>
                <span className="block truncate text-[0.75rem] opacity-70">
                  {film.genre} · {film.runtime}
                </span>
              </button>
            </motion.li>
          );
        })}
      </ul>
      <div className="mt-auto pt-5">
        <ActivityProblem error={error} />
        <button
          type="button"
          onClick={() => {
            lockIn().catch(() => undefined);
          }}
          disabled={!picked || busy}
          className="min-h-14 w-full rounded-full bg-paper text-sm font-semibold text-ink transition disabled:bg-white/20 disabled:text-white/50 tap"
        >
          Lock in
        </button>
      </div>
    </>,
  );
}

// ---------------------------------------------------------------- the screening

function Watch({
  movie,
  duo,
  partner,
  me,
  presence,
  onClose,
  onTalk,
}: ActivityScreenProps & { movie: Movie }) {
  const app = useApp();
  const { toast } = useToast();
  const { playback } = useDuoContext();
  const player = movieService.player;
  const snapshot = useScreening();
  const shared = duo.movie.playback;
  const listening = playback.listening.movie;
  const [elapsed, setElapsed] = useState(() => positionNow(shared, movie.screeningMs));
  const [floats, setFloats] = useState<Float[]>([]);
  const [scenePrompt, setScenePrompt] = useState(false);
  const progress = useMotionValue(0);
  const scrubRef = useRef<HTMLDivElement>(null);
  const playing = listening && snapshot.playing && snapshot.movieId === movie.id;
  const scene = duo.movie.sceneReactions.filter((reaction) => reaction.movieId === movie.id);
  const sceneSaid = scene.some((reaction) => reaction.from === "me");
  const sceneShared = sceneSaid && scene.some((reaction) => reaction.from === "them");
  const partnerHere = presence.state === "in_activity" && presence.room === "movie";

  const float = (emoji: string, mine: boolean) => {
    const id = Date.now() + Math.random();
    setFloats((current) => [...current, { id, emoji, mine }]);
    window.setTimeout(() => setFloats((current) => current.filter((item) => item.id !== id)), FLOAT_MS);
  };

  // Warm the score up once the room has arrived, so play doesn't wait for the
  // audio device; let it go again on the way out.
  useEffect(() => {
    const cancel = whenSettled(() => player.prepare(), PREPARE_AFTER_MS);
    return () => {
      cancel();
      player.release();
    };
  }, [player]);

  // The clock: subtitles and "that scene" ride the position (this device's while
  // it plays along, else the Duo's).
  useEffect(() => {
    const where = () => (listening ? player.position() : positionNow(shared, movie.screeningMs));
    let frame = 0;
    const tick = () => {
      progress.set(Math.min(1, where() / movie.screeningMs));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    const clock = window.setInterval(() => {
      const position = where();
      setElapsed(position);
      if (!playing) return;
      if (!sceneSaid && position >= movie.moment.atMs && position < movie.moment.atMs + 12000) {
        setScenePrompt(true);
      }
    }, 400);
    return () => {
      cancelAnimationFrame(frame);
      window.clearInterval(clock);
    };
  }, [player, movie, progress, playing, sceneSaid, listening, shared]);

  useDuoEvents(duo.id, (event) => {
    if (
      event.type === "duo:reaction_added" &&
      event.who === "them" &&
      (event.target.kind === "scene" || event.target.kind === "screening")
    ) {
      float(event.emoji, false);
    }
  });

  const toggle = async () => {
    if (playing) {
      const at = player.position();
      player.pause();
      app.mediaCommand(duo.id, "movie", { action: "pause", positionMs: at });
      return;
    }
    // One thing at a time: the music stops on this device when a screening starts.
    musicService.player.pause();
    const at = positionNow(shared, movie.screeningMs);
    playback.listen("movie");
    if (player.getSnapshot().movieId !== movie.id || Math.abs(player.position() - at) > 1500) {
      player.load(movie, at);
    }
    await player.play();
    // Already playing for the other person: this only joins in.
    if (!shared.playing) app.mediaCommand(duo.id, "movie", { action: "play", positionMs: at });
  };

  const scrub = (clientX: number) => {
    const box = scrubRef.current?.getBoundingClientRect();
    if (!box) return;
    const ratio = Math.max(0, Math.min(1, (clientX - box.left) / box.width));
    const target = Math.round(ratio * movie.screeningMs);
    if (listening) player.seek(target);
    progress.set(ratio);
    setElapsed(target);
    app.mediaCommand(duo.id, "movie", { action: "seek", positionMs: target });
  };

  const subtitle = duo.movie.subtitles
    ? [...movie.subtitles].reverse().find((line) => elapsed >= line.atMs && elapsed < line.atMs + 6000)
    : undefined;

  return (
    <ActivityShell
      title="Movie Room"
      room="movie"
      exit="back"
      partner={{ person: partner, presence }}
      onClose={() => {
        // Stepping out pauses the screening for both: you watch it together.
        if (playing) {
          const at = player.position();
          player.pause();
          app.mediaCommand(duo.id, "movie", { action: "pause", positionMs: at });
        }
        onClose();
      }}
    >
      <div className="relative mt-3 overflow-hidden rounded-[1.4rem] bg-black shadow-[0_24px_60px_-24px_hsl(0_0%_0%/0.9)]">
        <div className="aspect-video w-full">
          <Screening movie={movie} playing={playing} positionOf={() => player.position()} />
        </div>
        {/* Subtitles sit over the picture, like they would. */}
        <AnimatePresence>
          {subtitle && (
            <motion.p
              key={subtitle.atMs}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="absolute inset-x-3 bottom-3 rounded-lg bg-black/45 px-2 py-1 text-center text-[0.8rem] leading-snug text-white"
            >
              {subtitle.text}
            </motion.p>
          )}
        </AnimatePresence>
        <div className="pointer-events-none absolute inset-0" aria-hidden>
          {floats.map((item) => (
            <span
              key={item.id}
              className="animate-float-away absolute bottom-10 text-3xl"
              style={{ left: item.mine ? "68%" : "22%" }}
            >
              {item.emoji}
            </span>
          ))}
        </div>
        {!playing && (
          <button
            type="button"
            onClick={toggle}
            aria-label="Play"
            className="absolute inset-0 flex items-center justify-center bg-black/35"
          >
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-paper text-ink shadow-xl">
              <Play className="ml-0.5 h-7 w-7" />
            </span>
          </button>
        )}
      </div>

      <div className="mt-3">
        <div
          ref={scrubRef}
          role="slider"
          tabIndex={0}
          aria-label="Screening position"
          aria-valuemin={0}
          aria-valuemax={Math.round(movie.screeningMs / 1000)}
          aria-valuenow={Math.round(elapsed / 1000)}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            scrub(event.clientX);
          }}
          onPointerMove={(event) => {
            if (event.buttons > 0) scrub(event.clientX);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowRight") player.seek(player.position() + 5000);
            if (event.key === "ArrowLeft") player.seek(player.position() - 5000);
          }}
          className="flex h-7 cursor-pointer items-center"
        >
          <span className="relative h-1.5 w-full overflow-hidden rounded-full bg-white/15">
            <motion.span className="absolute inset-0 origin-left rounded-full bg-white" style={{ scaleX: progress }} />
          </span>
        </div>
        <div className="flex justify-between text-[0.75rem] tabular-nums text-white/55">
          <span>{formatDuration(elapsed)}</span>
          <span>{movieService.sourceLabel}</span>
          <span>{formatDuration(movie.screeningMs)}</span>
        </div>
      </div>

      <div className="mt-2 flex items-center gap-2">
        <motion.button
          type="button"
          onClick={toggle}
          whileTap={{ scale: 0.94 }}
          aria-label={playing ? "Pause" : "Play"}
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-paper text-ink"
        >
          {playing ? <Pause className="h-5 w-5" /> : <Play className="ml-0.5 h-5 w-5" />}
        </motion.button>
        <button
          type="button"
          onClick={() => app.setSubtitles(duo.id, !duo.movie.subtitles)}
          aria-pressed={duo.movie.subtitles}
          className={cn(
            "flex min-h-11 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors",
            duo.movie.subtitles ? "bg-paper text-ink" : "bg-white/10 text-white/80 hover:bg-white/15",
          )}
        >
          <Captions className="h-4 w-4" aria-hidden /> Subtitles
        </button>
        <button
          type="button"
          onClick={() => player.setMuted(!snapshot.muted)}
          aria-label={snapshot.muted ? "Unmute" : "Mute"}
          className="flex h-11 w-11 items-center justify-center rounded-full text-white/75 transition hover:bg-white/10"
        >
          {snapshot.muted ? <VolumeX className="h-[1.1rem] w-[1.1rem]" /> : <Volume2 className="h-[1.1rem] w-[1.1rem]" />}
        </button>
        <span className="ml-auto flex shrink-0 items-center gap-1.5 text-[0.77rem] text-white/60">
          <Portrait src={me.photo} label="You" size={20} className="ring-1" />
          <Portrait src={partner.photo} label={partner.name} size={20} className="-ml-2.5 ring-1" />
          {shared.playing && !listening && (partnerHere || shared.by === "them")
            ? `${partner.name} is watching · tap play to join`
            : partnerHere && shared.playing
              ? "Watching together"
              : `You · ${partner.name}`}
        </span>
      </div>

      <div className="mt-3">
        <p className="font-title text-[1.3rem] leading-tight">{movie.title}</p>
        <p className="text-xs text-white/60">
          {movie.genre} · {movie.year} · {movie.runtime}
        </p>
        <p className="mt-1.5 text-[0.82rem] leading-relaxed text-white/70">{movie.description}</p>
      </div>

      <div className="mt-3 flex items-center gap-2">
        {REACTIONS.map((emoji) => (
          <motion.button
            key={emoji}
            type="button"
            whileTap={{ scale: 0.88 }}
            onClick={() => {
              float(emoji, true);
              app.reactToScreening(duo.id, emoji);
            }}
            aria-label={`React ${emoji}`}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-lg transition-colors hover:bg-white/15"
          >
            {emoji}
          </motion.button>
        ))}
        <button
          type="button"
          onClick={() => {
            player.pause();
            app.mediaCommand(duo.id, "movie", { action: "clear" });
          }}
          className="ml-auto min-h-11 rounded-full px-3 text-xs font-semibold text-white/70 ring-1 ring-white/20 transition hover:bg-white/10"
        >
          Watch something else
        </button>
      </div>

      {/* "That scene…": one prompt, at the moment worth talking about. */}
      <AnimatePresence>
        {scenePrompt && !sceneSaid && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            className="mt-4 rounded-[1.4rem] bg-paper p-4 text-ink shadow-2xl"
          >
            <p className="font-title text-[1.15rem]">That scene…</p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {SCENE_CHOICES.map(({ label, reaction }) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => {
                    float("💬", true);
                    app
                      .reactToScene(duo.id, movie.id, reaction)
                      .catch((error: unknown) =>
                        toast({ title: "Couldn't save that", description: describeError(error) }),
                      );
                    setScenePrompt(false);
                  }}
                  className="min-h-10 rounded-full bg-muted px-3.5 text-[0.82rem] font-medium transition hover:bg-accent"
                >
                  {label}
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {sceneSaid && (
        <button
          type="button"
          onClick={onTalk}
          className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-white/10 text-sm font-semibold text-white ring-1 ring-white/20 transition hover:bg-white/15"
        >
          <MessageCircle className="h-4 w-4" aria-hidden />{" "}
          {sceneShared ? "You both reacted to that. Talk about it" : "Talk about that scene"}
        </button>
      )}
      <div className="pb-2" />
    </ActivityShell>
  );
}
