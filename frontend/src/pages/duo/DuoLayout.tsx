import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { HeartOff } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Link,
  Outlet,
  useLocation,
  useNavigate,
  useNavigationType,
  useParams,
} from "react-router-dom";
import { duoRoomPath, ROUTES } from "@/app/routes";
import { firstName, type DuoContext } from "@/components/duo/duoContext";
import { ROOM_ICONS, ROOM_TONES } from "@/components/duo/icons";
import { StatusBarScrim } from "@/components/layout/StatusBarScrim";
import { useSharedPlayback } from "@/hooks/useSharedPlayback";
import { useStableCallback } from "@/hooks/useStableCallback";
import { UNKNOWN_PRESENCE } from "@/lib/duo";
import { EASE_OUT_QUINT } from "@/lib/motion";
import { isRecord } from "@/lib/parse";
import { deriveSharedSignals } from "@/lib/sharedContext";
import { cn } from "@/lib/utils";
import { profileCache, realtime } from "@/services";
import { useApp } from "@/state/useApp";
import type { DuoRoomId } from "@/types";

/** A room opening from the card that was tapped. */
interface Launch {
  room: DuoRoomId;
  path: string;
  /** The card's box relative to the Duo's frame. */
  from: { x: number; y: number; width: number; height: number };
  frame: { width: number; height: number };
  phase: "grow" | "reveal";
}

/**
 * The private space two matched students share. Resolves the Duo from the URL,
 * keeps it marked as seen while open, and hands every Duo screen its context.
 * Duo lives outside the tab bar: it's entered from a match, not navigated to.
 * Rooms open with a card-to-room transition, and leaving the Duo stops any
 * music or screening that was playing.
 */
export default function DuoLayout() {
  const { duoId = "" } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const navigationType = useNavigationType();
  const reduce = useReducedMotion();
  const {
    duos,
    currentUser,
    markDuoSeen,
    syncDuo,
    loadActivities,
    loadRooms,
    presenceOf,
    deletedPartnerDuos,
  } = useApp();
  const partnerDeleted = deletedPartnerDuos.has(duoId);
  const rootRef = useRef<HTMLDivElement>(null);
  const [launch, setLaunch] = useState<Launch | null>(null);

  const duo = duos.find((d) => d.id === duoId);
  const profile = duo ? profileCache.get(duo.profileId) : undefined;
  const active = duo?.status === "active" ? duo : undefined;

  // True until this Duo's own history has arrived: the runs and the shared
  // moments. The Duo home shows its skeletons for exactly that long, so what
  // is on screen is the real wait rather than a timer.
  const [contentLoading, setContentLoading] = useState(true);

  // The server has the last word: is this Duo still open, who's in it now, and
  // where each activity stands.
  useEffect(() => {
    // A deleted account's Duo is held, not open: there is nothing to sync.
    if (!duoId || partnerDeleted) return;
    const controller = new AbortController();
    setContentLoading(true);
    syncDuo(duoId, controller.signal).catch(() => undefined);
    // Settles whether it succeeded or not: a failure leaves the Duo as this
    // device has it, and the screens offer their own retry.
    loadActivities(duoId)
      .catch(() => undefined)
      .finally(() => {
        if (!controller.signal.aborted) setContentLoading(false);
      });
    loadRooms(duoId).catch(() => undefined); // a reconnect, or opening the Duo again, retries
    return () => controller.abort();
  }, [duoId, partnerDeleted, syncDuo, loadActivities, loadRooms]);

  // The music and film follow the Duo's shared playback while it's open.
  const playback = useSharedPlayback(active, active ? presenceOf(active.id) : UNKNOWN_PRESENCE);

  // Anything that arrives while the Duo is open counts as seen.
  const activeId = active?.id;
  const activityKey = active
    ? `${active.messages.length}:${active.runs.map((run) => run.status).join(",")}:${active.invitations.length}`
    : "";
  useEffect(() => {
    if (activeId) markDuoSeen(activeId);
  }, [activeId, activityKey, markDuoSeen]);

  // While the Duo is open, this app is in its live room: the other person's presence
  // (and, later, everything they do) arrives here.
  useEffect(() => {
    if (!activeId) return;
    realtime.joinDuo(activeId);
    return () => realtime.leaveDuo(activeId);
  }, [activeId]);

  const signals = useMemo(
    () => (profile ? deriveSharedSignals(currentUser, profile) : []),
    [profile, currentUser],
  );

  const openRoom = useStableCallback((room: DuoRoomId, from?: HTMLElement | null, path?: string) => {
    if (!active) return;
    const target = path ?? duoRoomPath(active.id, room);
    const frame = rootRef.current?.getBoundingClientRect();
    const box = from?.getBoundingClientRect();
    if (reduce || !frame || !box) {
      navigate(target, { state: { canGoBack: true } });
      return;
    }
    setLaunch({
      room,
      path: target,
      from: { x: box.left - frame.left, y: box.top - frame.top, width: box.width, height: box.height },
      frame: { width: frame.width, height: frame.height },
      phase: "grow",
    });
  });

  if (partnerDeleted) {
    return (
      <div className="duo-atmosphere flex min-h-app flex-col items-center justify-center px-8 text-center">
        <h1 className="font-display text-2xl">This account was deleted.</h1>
        <p className="mt-1.5 max-w-xs text-sm text-muted-foreground">
          If they come back within 30 days, your Duo will be here as it was.
        </p>
        <Link
          to={ROUTES.matches}
          replace
          className="mt-6 flex min-h-12 items-center rounded-full bg-primary px-6 text-sm font-semibold text-ink"
        >
          Back to Matches
        </Link>
      </div>
    );
  }

  if (!active || !profile) {
    return (
      <div className="duo-atmosphere flex min-h-app flex-col items-center justify-center px-8 text-center">
        <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-card text-muted-foreground ring-1 ring-border">
          <HeartOff className="h-6 w-6" aria-hidden />
        </span>
        <h1 className="mt-4 font-display text-2xl">Couldn't find this Duo.</h1>
        <p className="mt-1.5 max-w-xs text-sm text-muted-foreground">
          It may have ended, or this link is out of date.
        </p>
        <Link
          to={ROUTES.matches}
          replace
          className="mt-6 flex min-h-12 items-center rounded-full bg-primary px-6 text-sm font-semibold text-ink"
        >
          Back to Matches
        </Link>
      </div>
    );
  }

  const context: DuoContext = {
    duo: active,
    profile,
    signals,
    viewer: currentUser,
    partner: { role: "them", name: profile.name, photo: profile.thumbnails[0] },
    me: { role: "me", name: firstName(currentUser), photo: currentUser?.thumbnails[0] },
    presence: presenceOf(active.id),
    playback,
    contentLoading,
    openRoom,
  };

  const back = navigationType === "POP";
  const deep = /\/(play|room|moments)\b/.test(location.pathname);
  const state = isRecord(location.state) ? location.state : {};
  // Arriving from the Match Moment, the photos are already in place; a launched
  // room is already covered by its expanding card. Both bring in the rest themselves.
  const arrived = state.fromMatch === true || state.launched === true;

  return (
    <div ref={rootRef} className="duo-atmosphere relative min-h-app">
      <StatusBarScrim className="duo-atmosphere" />
      <motion.div
        key={location.pathname}
        initial={
          arrived
            ? false
            : reduce
              ? { opacity: 0 }
              : deep && !back
                ? { opacity: 0, scale: 0.985 }
                : { opacity: 0, x: back ? -18 : 18 }
        }
        animate={{ opacity: 1, x: 0, scale: 1 }}
        transition={{ duration: reduce ? 0.15 : 0.28, ease: EASE_OUT_QUINT }}
        className="min-h-app"
      >
        <Outlet context={context} />
      </motion.div>

      <AnimatePresence>
        {launch && (
          <RoomLaunchOverlay
            key={launch.path}
            launch={launch}
            onCovered={() => {
              navigate(launch.path, { state: { canGoBack: true, launched: true } });
              setLaunch((current) => (current ? { ...current, phase: "reveal" } : current));
            }}
            onRevealed={() => setLaunch(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

/**
 * The tapped room card grows to fill the screen in the room's colours; the
 * room mounts underneath and the cover fades away. Transforms only.
 */
function RoomLaunchOverlay({
  launch,
  onCovered,
  onRevealed,
}: {
  launch: Launch;
  onCovered: () => void;
  onRevealed: () => void;
}) {
  const { from, frame, room, phase } = launch;
  const Icon = ROOM_ICONS[room];
  const start = {
    x: from.x + from.width / 2 - frame.width / 2,
    y: from.y + from.height / 2 - frame.height / 2,
    scaleX: from.width / frame.width,
    scaleY: from.height / frame.height,
  };
  return (
    <motion.div
      aria-hidden
      className={cn(
        "pointer-events-none fixed inset-0 z-70 overflow-hidden rounded-[1.6rem]",
        ROOM_TONES[room].deep,
      )}
      initial={{ ...start, opacity: 1 }}
      animate={
        phase === "grow"
          ? { x: 0, y: 0, scaleX: 1, scaleY: 1, opacity: 1 }
          : { x: 0, y: 0, scaleX: 1, scaleY: 1, opacity: 0 }
      }
      transition={
        phase === "grow"
          ? { duration: 0.42, ease: EASE_OUT_QUINT }
          : { duration: 0.28, ease: "easeOut", delay: 0.05 }
      }
      onAnimationComplete={() => (phase === "grow" ? onCovered() : onRevealed())}
      style={{ transformOrigin: "50% 50%", willChange: "transform, opacity" }}
    >
      <motion.span
        className="absolute left-1/2 top-[38%] flex h-16 w-16 -translate-x-1/2 items-center justify-center rounded-2xl bg-white/10 text-white"
        initial={{ opacity: 0 }}
        animate={{ opacity: phase === "grow" ? 1 : 0 }}
        transition={{ duration: 0.2, delay: phase === "grow" ? 0.18 : 0 }}
      >
        <Icon className="h-7 w-7" />
      </motion.span>
    </motion.div>
  );
}
