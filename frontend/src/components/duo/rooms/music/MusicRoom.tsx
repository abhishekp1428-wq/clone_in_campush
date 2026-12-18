import { AnimatePresence, motion, useMotionValue } from "framer-motion";
import {
  Disc3,
  ListMusic,
  MessageCircle,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useDuoContext } from "@/components/duo/duoContext";
import { useToast } from "@/components/ui/use-toast";
import { useNavigate } from "react-router-dom";
import { duoActivityPath } from "@/app/routes";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { CAN_GO_BACK } from "@/hooks/useBackNavigation";
import { useDuoEvents } from "@/hooks/useDuoEvents";
import { useMusicPlayer } from "@/hooks/useMediaPlayers";
import { whenSettled } from "@/lib/idle";
import { formatDuration, formatProgress, trackOf } from "@/lib/media";
import { positionNow, sendITunesNextOnce } from "@/lib/playback";
import { SPRING } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { musicService } from "@/services";
import { describeError } from "@/services/api";
import { useApp } from "@/state/useApp";
import type { MusicReactionEmoji, Participant } from "@/types";
import { ActivityShell, Portrait } from "../../activities/ActivityShell";
import type { ActivityScreenProps } from "../../activities/types";
import { QueueSheet } from "./QueueSheet";
import { TrackCover } from "./TrackArt";
import { isPlayable } from "@/services/music/MusicService";

const REACTIONS: readonly MusicReactionEmoji[] = ["♥", "✨", "😂", "🔥"];
/** How long a floating reaction stays on screen (ms). */
const FLOAT_MS = 1800;
/** How long the room's entrance takes; the player warms up after it (ms). */
const PREPARE_AFTER_MS = 900;

interface Float {
  id: number;
  emoji: string;
  from: Participant;
}

/**
 * The Music Room: one player for the two of you. The queue, the song, play,
 * pause and seek are the Duo's (the server's), so you hear the same thing at
 * the same moment. Sound is made on each device (nothing streamed), and only
 * once you've tapped play: if the other person is already playing, that tap
 * listens along.
 */
export function MusicRoom({ duo, partner, me, presence, onClose, onTalk }: ActivityScreenProps) {
  const app = useApp();
  const { toast } = useToast();
  const navigate = useNavigate();
  const { playback } = useDuoContext();
  const player = musicService.player;
  const snapshot = useMusicPlayer();
  const [queueOpen, setQueueOpen] = useState(false);
  const [exitOpen, setExitOpen] = useState(false);
  const [floats, setFloats] = useState<Float[]>([]);
  const [elapsed, setElapsed] = useState(0);
  const progress = useMotionValue(0);
  const scrubRef = useRef<HTMLDivElement>(null);

  const shared = duo.music.playback;
  const listening = playback.listening.music;
  const currentItem =
    duo.music.queue.find((item) => item.id === duo.music.currentItemId) ?? duo.music.queue[0];
  const track = trackOf(currentItem);
  const effectiveDuration = track?.kind === "itunes" ? Math.min(player.previewDuration?.() ?? track.durationMs, 30_000) : track?.durationMs ?? 0;
  const playing = listening && snapshot.playing && snapshot.trackId === track?.id;
  const index = duo.music.queue.findIndex((item) => item.id === currentItem?.id);
  const myReaction = duo.music.reactions.find((r) => r.trackId === track?.id && r.from === "me");
  const theirReaction = duo.music.reactions.find((r) => r.trackId === track?.id && r.from === "them");
  const bothLoved = Boolean(myReaction && theirReaction);
  const partnerHere = presence.state === "in_activity" && presence.room === "music";

  const float = useCallback((emoji: string, from: Participant) => {
    const id = Date.now() + Math.random();
    setFloats((current) => [...current, { id, emoji, from }]);
    window.setTimeout(() => setFloats((current) => current.filter((item) => item.id !== id)), FLOAT_MS);
  }, []);

  // Opening the audio device costs a few hundred ms, so do it once the room has
  // finished arriving rather than under the play button, and let it go on exit.
  useEffect(() => {
    const cancel = whenSettled(() => player.prepare(), PREPARE_AFTER_MS);
    return () => {
      cancel();
      player.release();
    };
  }, [player]);

  // Where the song is: this device's player while it plays along, else the
  // shared position. The bar rides a motion value; the clock ticks twice a second.
  useEffect(() => {
    if (!track) return;
    const where = () => Math.min(effectiveDuration, listening ? player.position() : positionNow(shared, effectiveDuration));
    let frame = 0;
    const tick = () => {
      progress.set(effectiveDuration > 0 ? Math.min(1, where() / effectiveDuration) : 0);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    setElapsed(where());
    const clock = window.setInterval(() => {
      const position = where();
      setElapsed(position);
      if (track.kind === "itunes" && listening && shared.playing && currentItem && position >= effectiveDuration) {
        sendITunesNextOnce(currentItem.id, () => app.mediaCommand(duo.id, "music", { action: "next", fromItemId: currentItem.id }));
      }
    }, 500);
    return () => {
      cancelAnimationFrame(frame);
      window.clearInterval(clock);
    };
  }, [track, player, progress, listening, shared, effectiveDuration, currentItem, app, duo.id]);

  const failed = (what: string) => (error: unknown) =>
    toast({ title: `Couldn't ${what}`, description: describeError(error) });

  /** Another song in the queue, for both of you. */
  const choose = (itemId: string) => {
    const next = trackOf(duo.music.queue.find((entry) => entry.id === itemId));
    app.mediaCommand(duo.id, "music", { action: "select", itemId });
    if (next && listening && isPlayable(next)) {
      player.load(next, 0);
      if (shared.playing) void player.play();
    }
  };

  const skip = (delta: 1 | -1) => {
    const next = duo.music.queue[index + delta];
    if (next) choose(next.id);
  };

  // The other person's reactions float up here too.
  useDuoEvents(duo.id, (event) => {
    if (event.type === "duo:reaction_added" && event.who === "them" && event.target.kind === "track") {
      float(event.emoji, "them");
    }
  });

  const toggle = async () => {
    if (!track) return;
    if (playing) {
      const at = player.position();
      player.pause();
      app.mediaCommand(duo.id, "music", { action: "pause", positionMs: at });
      return;
    }
    // A tap: sound may start now. Playing along, from where the Duo is.
    const at = positionNow(shared, track.durationMs);
    playback.listen("music");
    if (isPlayable(track) && (player.getSnapshot().trackId !== track.id || Math.abs(player.position() - at) > 1500)) {
      player.load(track, at);
    }
    await player.play();
    // Already playing for the other person: this only joins in.
    if (!shared.playing) app.mediaCommand(duo.id, "music", { action: "play", positionMs: at });
  };

  const react = (emoji: MusicReactionEmoji) => {
    if (!track) return;
    if (myReaction?.emoji !== emoji) float(emoji, "me");
    app.reactToTrack(duo.id, track.id, emoji).catch(failed("save that reaction"));
  };

  const scrub = (clientX: number) => {
    const box = scrubRef.current?.getBoundingClientRect();
    if (!box || !track) return;
    const ratio = Math.max(0, Math.min(1, (clientX - box.left) / box.width));
    const to = Math.max(0, Math.min(effectiveDuration, Math.round(ratio * effectiveDuration)));
    if (listening) player.seek(to);
    progress.set(ratio);
    setElapsed(to);
    app.mediaCommand(duo.id, "music", { action: "seek", positionMs: to });
  };

  const seekBy = (deltaMs: number) => {
    if (!track) return;
    const to = Math.max(0, Math.min(effectiveDuration, (listening ? player.position() : elapsed) + deltaMs));
    if (listening) player.seek(to);
    app.mediaCommand(duo.id, "music", { action: "seek", positionMs: to });
  };

  const partnerLine = partnerHere
    ? shared.playing
      ? `${partner.name} is listening`
      : `${partner.name} is here`
    : shared.playing && shared.by === "them" && !listening
      ? `${partner.name} is playing this · tap play to listen along`
      : presence.state === "online"
        ? `${partner.name} isn't in the room right now`
        : `${partner.name} will hear this when they're back`;

  if (!track) {
    return (
      <ActivityShell title="Music Room" room="music" exit="back" onClose={onClose}>
        <div className="m-auto flex flex-col items-center gap-4 text-center text-white/75">
          <p>The queue is empty right now.</p>
          <button type="button" onClick={() => setQueueOpen(true)} className="rounded-full bg-paper px-5 py-3 font-semibold text-ink">Browse songs</button>
        </div>
        <QueueSheet open={queueOpen} duoId={duo.id} queue={duo.music.queue} currentItemId={duo.music.currentItemId} partner={partner} me={me} onClose={() => setQueueOpen(false)} onPlay={() => setQueueOpen(false)} onAdd={(trackId) => { app.addToQueue(duo.id, trackId).catch(failed("add that song")); }} />
      </ActivityShell>
    );
  }

  return (
    <ActivityShell
      title="Music Room"
      room="music"
      exit="back"
      partner={{ person: partner, presence }}
      onClose={() => (playing ? setExitOpen(true) : onClose())}
    >
      <div className="relative mt-4 flex flex-col items-center">
        {/* The record peeks out behind the cover while it plays. */}
        <div className="relative h-54 w-54">
          <motion.span
            className="absolute right-[-2.2rem] top-1/2 h-44 w-44 -translate-y-1/2 rounded-full bg-[#1b1420] ring-1 ring-white/10"
            animate={{ x: playing ? 0 : -18, opacity: playing ? 1 : 0.35 }}
            transition={SPRING.soft}
            aria-hidden
          >
            <span className={cn("absolute inset-0 rounded-full", playing && "animate-spin-slow")}>
              <span className="absolute inset-[34%] rounded-full bg-white/15" />
              <span className="absolute inset-[46%] rounded-full bg-white/40" />
            </span>
          </motion.span>
          <motion.div
            className="relative h-full w-full overflow-hidden rounded-[1.6rem] shadow-[0_24px_60px_-20px_hsl(340_60%_25%/0.9)]"
            animate={{ scale: playing ? 1 : 0.94 }}
            transition={SPRING.soft}
          >
            <TrackCover track={track} title={track.title} />
          </motion.div>
          {/* Reactions float away over the cover. */}
          <div className="pointer-events-none absolute inset-x-0 bottom-6 flex justify-center" aria-hidden>
            {floats.map((item) => (
              <span
                key={item.id}
                className="animate-float-away absolute text-3xl drop-shadow-sm"
                style={{ left: item.from === "me" ? "58%" : "34%" }}
              >
                {item.emoji}
              </span>
            ))}
          </div>
        </div>

        <h1 className="mt-6 text-center font-display text-[1.6rem] leading-tight">{track.title}</h1>
        <p className="text-sm text-white/70">{track.artist}</p>
        <p className="mt-1 text-[0.75rem] uppercase tracking-[0.16em] text-white/40" title={musicService.sourceLabel}>
          {track.kind !== "itunes" && track.mood ? `${track.mood} · Original track` : null}
        </p>
      </div>

      <div className="mt-5">
        <div
          ref={scrubRef}
          role="slider"
          tabIndex={0}
          aria-label="Playback position"
          aria-valuemin={0}
          aria-valuemax={Math.round(track.durationMs / 1000)}
          aria-valuenow={Math.round(elapsed / 1000)}
          aria-valuetext={`${formatDuration(elapsed)} of ${formatDuration(track.durationMs)}`}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            scrub(event.clientX);
          }}
          onPointerMove={(event) => {
            if (event.buttons > 0) scrub(event.clientX);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowRight") seekBy(5000);
            if (event.key === "ArrowLeft") seekBy(-5000);
          }}
          className="flex h-8 cursor-pointer items-center"
        >
          <span className="relative h-1.5 w-full overflow-hidden rounded-full bg-white/15">
            <motion.span
              className="absolute inset-0 origin-left rounded-full bg-white"
              style={{ scaleX: progress }}
            />
          </span>
        </div>
        <div className="flex justify-between text-[0.75rem] tabular-nums text-white/55">
          <span>{track.kind === "itunes" ? formatProgress(elapsed, effectiveDuration) : formatDuration(elapsed)}</span>
          {track.kind !== "itunes" && <span>{formatDuration(effectiveDuration)}</span>}
        </div>
      </div>

      <div className="mt-3 flex items-center justify-center gap-5">
        <button
          type="button"
          onClick={() => skip(-1)}
          disabled={index <= 0}
          aria-label="Previous track"
          className="flex h-11 w-11 items-center justify-center rounded-full text-white/80 transition hover:bg-white/10 disabled:opacity-30"
        >
          <SkipBack className="h-5 w-5" />
        </button>
        <motion.button
          type="button"
          onClick={toggle}
          whileTap={{ scale: 0.94 }}
          aria-label={playing ? "Pause" : "Play"}
          className="flex h-16 w-16 items-center justify-center rounded-full bg-paper text-ink shadow-xl"
        >
          {playing ? <Pause className="h-6 w-6" /> : <Play className="ml-0.5 h-6 w-6" />}
        </motion.button>
        <button
          type="button"
          onClick={() => skip(1)}
          disabled={index >= duo.music.queue.length - 1}
          aria-label="Next track"
          className="flex h-11 w-11 items-center justify-center rounded-full text-white/80 transition hover:bg-white/10 disabled:opacity-30"
        >
          <SkipForward className="h-5 w-5" />
        </button>
      </div>

      {snapshot.playBlocked && (
        <button type="button" onClick={() => { void player.play().catch(failed("play that preview")); }} className="mx-auto mt-3 block rounded-full bg-paper px-4 py-2 text-sm font-semibold text-ink">
          Tap to listen
        </button>
      )}

      <div className="mt-4 flex items-center gap-3">
        <button
          type="button"
          onClick={() => player.setMuted(!snapshot.muted)}
          aria-label={snapshot.muted ? "Unmute" : "Mute"}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white/75 transition hover:bg-white/10"
        >
          {snapshot.muted ? <VolumeX className="h-[1.15rem] w-[1.15rem]" /> : <Volume2 className="h-[1.15rem] w-[1.15rem]" />}
        </button>
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(snapshot.volume * 100)}
          onChange={(event) => player.setVolume(Number(event.target.value) / 100)}
          aria-label="Volume"
          // A 6px track with transparent padding around it: easy to hit, still slim.
          className="box-content h-1.5 min-w-0 flex-1 cursor-pointer appearance-none rounded-full bg-white/20 bg-clip-content py-[0.95rem] accent-white"
        />
        <button
          type="button"
          onClick={() => setQueueOpen(true)}
          className="flex min-h-10 shrink-0 items-center gap-1.5 rounded-full bg-white/10 px-3 text-xs font-semibold text-white/85 transition hover:bg-white/15"
        >
          <ListMusic className="h-4 w-4" aria-hidden /> Queue · {duo.music.queue.length}
        </button>
      </div>

      <div className="mt-5 flex items-center justify-center gap-2">
        {REACTIONS.map((emoji) => (
          <motion.button
            key={emoji}
            type="button"
            onClick={() => react(emoji)}
            whileTap={{ scale: 0.88 }}
            aria-label={`React ${emoji}`}
            aria-pressed={myReaction?.emoji === emoji}
            className={cn(
              "flex h-11 w-11 items-center justify-center rounded-full text-lg transition-colors",
              myReaction?.emoji === emoji
                ? "bg-paper text-ink"
                : "bg-white/10 hover:bg-white/15",
            )}
          >
            {emoji}
          </motion.button>
        ))}
      </div>

      <AnimatePresence>
        {bothLoved && (
          <motion.p
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="mt-3 text-center text-sm font-medium text-gold-ink"
          >
            You both liked this. Saved to your moments.
          </motion.p>
        )}
      </AnimatePresence>

      <div className="mt-auto pt-5">
        <p className="mb-3 flex items-center justify-center gap-2 text-xs text-white/60" aria-live="polite">
          <span className="flex items-center">
            <Portrait src={partner.photo} label={partner.name} size={22} className="ring-1" />
            <Portrait src={me.photo} label="You" size={22} className="-ml-2 ring-1" />
          </span>
          {partnerLine}
          {partnerHere && shared.playing && (
            <span className="ml-1 flex h-3 items-end gap-0.5" aria-hidden>
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className="animate-eq w-0.5 bg-success"
                  style={{ height: "100%", animationDelay: `${i * 0.18}s` }}
                />
              ))}
            </span>
          )}
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => navigate(duoActivityPath(duo.id, "song_swap"), { state: CAN_GO_BACK })}
            className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full bg-paper text-sm font-semibold text-ink tap"
          >
            <Disc3 className="h-4 w-4" aria-hidden /> Pick a song for each other
          </button>
          <button
            type="button"
            onClick={onTalk}
            aria-label="Open your conversation"
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-white/85 ring-1 ring-white/25 transition hover:bg-white/10"
          >
            <MessageCircle className="h-[1.15rem] w-[1.15rem]" />
          </button>
        </div>
      </div>

      <QueueSheet
        open={queueOpen}
        duoId={duo.id}
        queue={duo.music.queue}
        currentItemId={currentItem?.id ?? null}
        partner={partner}
        me={me}
        onClose={() => setQueueOpen(false)}
        onPlay={(itemId) => {
          choose(itemId);
          setQueueOpen(false);
        }}
        onAdd={(trackId) => {
          app.addToQueue(duo.id, trackId).catch(failed("add that song"));
        }}
      />

      <BottomSheet open={exitOpen} onClose={() => setExitOpen(false)} title="Keep the music going?">
        <p className="-mt-1 text-sm text-muted-foreground">
          It keeps playing for both of you while you're in the Duo. Pausing pauses it for {partner.name} too.
        </p>
        <div className="mt-4 flex flex-col gap-2">
          <button
            type="button"
            onClick={() => {
              setExitOpen(false);
              onClose();
            }}
            className="min-h-12 rounded-full bg-primary text-sm font-semibold text-ink tap"
          >
            Back to your Duo
          </button>
          <button
            type="button"
            onClick={() => {
              const at = player.position();
              player.pause();
              app.mediaCommand(duo.id, "music", { action: "pause", positionMs: at });
              setExitOpen(false);
              onClose();
            }}
            className="min-h-12 rounded-full text-sm font-semibold ring-1 ring-border transition hover:bg-muted"
          >
            Pause and leave
          </button>
        </div>
      </BottomSheet>
    </ActivityShell>
  );
}
