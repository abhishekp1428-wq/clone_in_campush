import { motion } from "framer-motion";
import { ArrowRight, Check, Play } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { duoRoomPath } from "@/app/routes";
import { TrackCover } from "@/components/duo/rooms/music/TrackArt";
import { CAN_GO_BACK } from "@/hooks/useBackNavigation";
import { trackById } from "@/lib/media";
import { EASE_OUT_QUINT, SPRING } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { musicService } from "@/services";
import { useApp } from "@/state/useApp";
import {
  ActivityLoading,
  ActivityProblem,
  ActivityShell,
  Portrait,
  ReadyToReveal,
  WaitingForPartner,
} from "./ActivityShell";
import type { ActivityScreenProps } from "./types";
import { useRun } from "./useRun";

/** "Pick a song for each other": choose one, they choose one, both join the queue. */
export function SongSwap({ duo, partner, me, presence, live, onClose }: ActivityScreenProps) {
  const { revealRun, mediaCommand } = useApp();
  const navigate = useNavigate();
  const { run, error, limit, busy, answer, act, restart } = useRun(duo, "song_swap");
  const [stage, setStage] = useState<"pick" | "countdown" | "revealed">("pick");
  const [picked, setPicked] = useState<string | null>(null);

  const catalog = musicService.catalog();

  const shell = (children: ReactNode) => (
    <ActivityShell
      title="Pick a song for each other"
      room="music"
      partner={{ person: partner, presence }}
      onClose={onClose}
    >
      {children}
    </ActivityShell>
  );

  if (!run) {
    return (
      <ActivityLoading
        limit={limit}
        title="Pick a song for each other"
        room="music"
        error={error}
        onRetry={restart}
        onClose={onClose}
      />
    );
  }

  if (run.status === "completed" && stage !== "countdown") {
    const mine = trackById(run.mine);
    const theirs = trackById(run.theirs);
    const playTheirs = () => {
      const item = duo.music.queue.find((entry) => entry.trackId === run.theirs);
      if (item) mediaCommand(duo.id, "music", { action: "select", itemId: item.id });
      navigate(duoRoomPath(duo.id, "music"), { state: CAN_GO_BACK });
    };
    return shell(
      <>
        <h1 className="mt-6 text-center font-display text-[1.7rem] leading-tight">
          Your Duo playlist is taking shape.
        </h1>
        <div className="mt-6 space-y-3">
          {[
            { track: theirs, label: `${partner.name} picked this for you`, photo: partner.photo, delay: 0.1 },
            { track: mine, label: `You picked this for ${partner.name}`, photo: me.photo, delay: 0.25 },
          ].map(({ track, label, photo, delay }) =>
            track ? (
              <motion.div
                key={track.id}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...SPRING.soft, delay }}
                className="flex items-center gap-3 rounded-[1.4rem] bg-paper p-3 text-ink shadow-xl"
              >
                <span className="h-16 w-16 shrink-0 overflow-hidden rounded-xl">
                  <TrackCover track={track} rounded="rounded-xl" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 text-[0.75rem] font-semibold uppercase tracking-wider text-muted-foreground">
                    <Portrait src={photo} label={label} size={16} className="ring-0" />
                    {label}
                  </span>
                  <span className="mt-0.5 block truncate font-title text-[1.15rem]">{track.title}</span>
                  <span className="block truncate text-xs text-muted-foreground">{track.artist}</span>
                </span>
              </motion.div>
            ) : null,
          )}
        </div>
        <p className="mt-4 flex items-center justify-center gap-1.5 text-xs text-white/60">
          <Check className="h-3.5 w-3.5" aria-hidden /> Both added to your queue
        </p>
        <div className="mt-auto flex flex-col gap-2 pt-6">
          <button
            type="button"
            onClick={playTheirs}
            className="flex min-h-14 items-center justify-center gap-2 rounded-full bg-paper text-sm font-semibold text-ink tap"
          >
            <Play className="h-4 w-4" aria-hidden /> Play what they picked
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-12 rounded-full text-sm font-semibold text-white/80 ring-1 ring-white/20 transition hover:bg-white/10"
          >
            Back to your Duo
          </button>
        </div>
      </>,
    );
  }

  if (run.status === "waitingForPartner") {
    return shell(
      <WaitingForPartner partner={partner} live={live} lockedLabel="Your song is picked" onBack={onClose} />,
    );
  }

  if (run.status === "readyToReveal" || stage === "countdown") {
    return shell(
      <ReadyToReveal
        partner={partner}
        me={me}
        line={`${partner.name} picked one for you too.`}
        counting={stage === "countdown"}
        onReveal={() => setStage("countdown")}
        onCounted={() => {
          act((id) => revealRun(duo.id, id)).catch(() => undefined);
          setStage("revealed");
        }}
      />,
    );
  }

  return shell(
    <>
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: EASE_OUT_QUINT }}
        className="mt-5"
      >
        <h1 className="font-display text-[1.7rem] leading-tight">Pick a song for {partner.name}.</h1>
        <p className="mt-1 text-sm text-white/65">
          {run.partnerAnswered
            ? "They've picked one for you. You'll hear it once you send yours."
            : "They pick one for you too. Both reveal together."}
        </p>
      </motion.div>
      <ul className="no-scrollbar mt-5 grid grid-cols-2 gap-2.5 overflow-y-auto">
        {catalog.map((track, i) => (
          <motion.li
            key={track.id}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...SPRING.card, delay: 0.03 * i }}
          >
            <button
              type="button"
              aria-pressed={picked === track.id}
              onClick={() => setPicked(track.id)}
              className={cn(
                "w-full rounded-2xl p-2 text-left transition-colors",
                picked === track.id ? "bg-paper text-ink shadow-xl" : "bg-white/8 hover:bg-white/12",
              )}
            >
              <span className="block aspect-square w-full overflow-hidden rounded-xl">
                <TrackCover track={track} rounded="rounded-xl" />
              </span>
              <span className="mt-1.5 block truncate text-[0.82rem] font-semibold">{track.title}</span>
              <span className="block truncate text-[0.77rem] opacity-70">{track.artist}</span>
            </button>
          </motion.li>
        ))}
      </ul>
      <div className="mt-auto pt-4">
        <ActivityProblem error={error} />
        <button
          type="button"
          onClick={() => {
            if (!picked || busy) return;
            answer("pick", { type: "track", trackId: picked }).catch(() => undefined);
          }}
          disabled={!picked || busy}
          className="flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-paper text-sm font-semibold text-ink transition disabled:bg-white/20 disabled:text-white/50 tap"
        >
          Send it <ArrowRight className="h-4 w-4" aria-hidden />
        </button>
      </div>
    </>,
  );
}
