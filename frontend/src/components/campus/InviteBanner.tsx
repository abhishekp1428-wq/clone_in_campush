import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Gamepad2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { campusGamePath, gameRoomPath } from "@/app/routes";
import { useToast } from "@/components/ui/use-toast";
import { firstName } from "@/lib/campus";
import { SPRING } from "@/lib/motion";
import {
  campusGamesService,
  campusService,
  realtime,
  type GameInviteDto,
  type IncomingInvite,
} from "@/services";
import { describeError } from "@/services/api";
import { toPerson } from "@/services/campus/HttpCampusService";
import { outgoingInvite, useOutgoingInvite } from "@/state/campusInvites";
import { Avatar } from "./Avatar";
import { backToGame } from "./backToGame";

/** How often someone waiting on an invite checks it hasn't started without them. */
const WAITING_LOOK_MS = 4_000;

/** Seconds left until `expiresAt`, ticking. */
function useSecondsLeft(expiresAt: number | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (expiresAt === null) return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [expiresAt]);
  return expiresAt === null ? 0 : Math.max(0, Math.ceil((expiresAt - now) / 1000));
}

/** The minute an invitation lasts, drawn as a ring that runs out. */
function CountdownRing({ seconds, total }: { seconds: number; total: number }) {
  const radius = 16;
  const length = 2 * Math.PI * radius;
  return (
    <svg viewBox="0 0 40 40" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden>
      <circle cx="20" cy="20" r={radius} fill="none" strokeWidth="2.5" className="stroke-border" />
      <circle
        cx="20"
        cy="20"
        r={radius}
        fill="none"
        strokeWidth="2.5"
        strokeLinecap="round"
        className="stroke-primary transition-[stroke-dashoffset] duration-300 ease-linear"
        strokeDasharray={length}
        strokeDashoffset={length * (1 - seconds / total)}
      />
    </svg>
  );
}

const INVITE_SECONDS = 60;

/**
 * Game invitations, wherever the student is in the app: someone asking them to
 * play (accept or pass before the ring runs out), and the one they sent,
 * until it's answered. Accepting, on either side, opens the game.
 */
export function InviteBanner() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const reduce = useReducedMotion();
  const [incoming, setIncoming] = useState<IncomingInvite | null>(null);
  const [incomingGame, setIncomingGame] = useState<GameInviteDto | null>(null);
  const [busy, setBusy] = useState(false);
  const waiting = useOutgoingInvite();
  const incomingLeft = useSecondsLeft(incoming?.expiresAt ?? null);
  const waitingLeft = useSecondsLeft(waiting?.expiresAt ?? null);

  useEffect(
    () =>
      realtime.on((event) => {
        switch (event.type) {
          case "campus:invite":
            setIncoming({
              id: event.inviteId,
              from: toPerson(event.inviter),
              postId: event.postId,
              expiresAt: Date.parse(event.expiresAt),
            });
            break;
          case "campus:invite:cancelled":
            setIncoming((current) => (current?.id === event.inviteId ? null : current));
            break;
          case "campus:invite:declined": {
            const sent = outgoingInvite.get();
            if (sent?.id !== event.inviteId) break;
            outgoingInvite.set(null);
            toast({
              title: `${firstName(sent.to.name)} passed this time`,
              description: "No hard feelings. Their posts are still there.",
            });
            break;
          }
          case "campus:game:started":
            if (outgoingInvite.get()?.id === event.inviteId) {
              outgoingInvite.set(null);
              navigate(campusGamePath(event.gameId));
            }
            break;
          case "campus_game:invite":
            setIncomingGame(event.invite);
            break;
          case "campus_game:invite:declined":
            toast({
              title: "Game invite declined",
              description: "No worries — invite someone else or start an open room.",
            });
            break;
          default:
            break;
        }
      }),
    [navigate, toast],
  );

  // The acceptance normally arrives live. If the connection dropped at that moment
  // it never will, and the student would be left waiting outside a game that had
  // started, so while they wait they also look for themselves.
  const waitingId = waiting?.id;
  useEffect(() => {
    if (!waitingId) return undefined;
    const look = () => {
      campusService
        .currentGame()
        .then((gameId) => {
          if (!gameId || outgoingInvite.get()?.id !== waitingId) return;
          outgoingInvite.set(null);
          navigate(campusGamePath(gameId));
        })
        .catch(() => undefined); // the next look tries again
    };
    const timer = window.setInterval(look, WAITING_LOOK_MS);
    const off = realtime.on((event) => {
      if (event.type === "ready") look();
    });
    return () => {
      window.clearInterval(timer);
      off();
    };
  }, [navigate, waitingId]);

  // An invitation nobody answered just goes away.
  useEffect(() => {
    if (incoming && incomingLeft === 0) setIncoming(null);
  }, [incoming, incomingLeft]);
  useEffect(() => {
    if (waiting && waitingLeft === 0) {
      outgoingInvite.set(null);
      toast({ title: `No answer from ${firstName(waiting.to.name)}`, description: "Maybe later." });
    }
  }, [waiting, waitingLeft, toast]);

  const accept = async () => {
    if (!incoming) return;
    setBusy(true);
    try {
      const game = await campusService.accept(incoming.id);
      setIncoming(null);
      navigate(campusGamePath(game.id));
    } catch (error) {
      setIncoming(null);
      if (await backToGame(error, navigate)) return;
      toast({ title: "Couldn't start the game", description: describeError(error) });
    } finally {
      setBusy(false);
    }
  };

  const pass = () => {
    if (!incoming) return;
    void campusService.decline(incoming.id).catch(() => undefined);
    setIncoming(null);
  };

  const withdraw = () => {
    if (!waiting) return;
    void campusService.cancelInvite(waiting.id).catch(() => undefined);
    outgoingInvite.set(null);
  };

  const acceptGameInvite = async () => {
    if (!incomingGame) return;
    setBusy(true);
    try {
      const room = await campusGamesService.acceptInvite(incomingGame.id);
      setIncomingGame(null);
      navigate(gameRoomPath(room.id));
    } catch (error) {
      setIncomingGame(null);
      toast({ title: "Couldn't join room", description: describeError(error) });
    } finally {
      setBusy(false);
    }
  };

  const declineGameInvite = () => {
    if (!incomingGame) return;
    void campusGamesService.declineInvite(incomingGame.id).catch(() => undefined);
    setIncomingGame(null);
  };

  const gameLabel = (gt: GameInviteDto["gameType"]) =>
    gt === "ludo" ? "Ludo" : gt === "chess" ? "Chess" : gt === "quiz_battle" ? "Quiz Battle" : "Word Battle";

  const enter = reduce ? { opacity: 0 } : { opacity: 0, y: -24, scale: 0.96 };

  return (
    <div className="pointer-events-none fixed inset-x-3 top-[max(0.75rem,env(safe-area-inset-top))] z-40 mx-auto flex max-w-md flex-col gap-2">
      <AnimatePresence>
        {incoming && (
          <motion.section
            key={incoming.id}
            role="alertdialog"
            aria-label={`${incoming.from.name} wants to play This or That`}
            initial={enter}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -16, transition: { duration: 0.18 } }}
            transition={SPRING.sheet}
            className="glass pointer-events-auto flex items-center gap-3 rounded-[1.4rem] border border-border p-3 card-shadow"
          >
            <span className="relative flex h-12 w-12 shrink-0 items-center justify-center">
              <CountdownRing seconds={incomingLeft} total={INVITE_SECONDS} />
              <Avatar person={incoming.from} className="h-9 w-9 text-sm" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">
                {firstName(incoming.from.name)} wants to play
              </span>
              <span className="block text-xs text-muted-foreground">
                This or That · 5 quick rounds · {incomingLeft}s
              </span>
            </span>
            <button
              type="button"
              onClick={pass}
              className="min-h-10 rounded-full px-3 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted tap"
            >
              Not now
            </button>
            <button
              type="button"
              onClick={() => void accept()}
              disabled={busy}
              className="flex min-h-10 items-center gap-1.5 rounded-full bg-primary px-3.5 text-xs font-semibold text-primary-foreground disabled:opacity-60 tap"
            >
              <Gamepad2 className="h-3.5 w-3.5" aria-hidden />
              Play
            </button>
          </motion.section>
        )}
        {waiting && (
          <motion.section
            key={waiting.id}
            role="status"
            initial={enter}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -16, transition: { duration: 0.18 } }}
            transition={SPRING.sheet}
            className="glass pointer-events-auto flex items-center gap-3 rounded-[1.4rem] border border-border p-3 card-shadow"
          >
            <span className="relative flex h-12 w-12 shrink-0 items-center justify-center">
              <CountdownRing seconds={waitingLeft} total={INVITE_SECONDS} />
              <Avatar person={waiting.to} className="h-9 w-9 text-sm" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">
                Waiting for {firstName(waiting.to.name)}…
              </span>
              <span className="block text-xs text-muted-foreground">
                The game opens as soon as they say yes.
              </span>
            </span>
            <button
              type="button"
              onClick={withdraw}
              aria-label="Withdraw the invite"
              className="flex h-10 w-10 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted tap"
            >
              <X className="h-4 w-4" />
            </button>
          </motion.section>
        )}
        {incomingGame && (
          <motion.section
            key={incomingGame.id}
            role="alertdialog"
            aria-label={`${incomingGame.fromPerson.name} invited you to ${gameLabel(incomingGame.gameType)}`}
            initial={enter}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -16, transition: { duration: 0.18 } }}
            transition={SPRING.sheet}
            className="glass pointer-events-auto flex items-center gap-3 rounded-[1.4rem] border border-border p-3 card-shadow"
          >
            <Avatar
              person={{
                publicId: incomingGame.fromPerson.publicId,
                name: incomingGame.fromPerson.name,
                photoUrl: incomingGame.fromPerson.photoUrl ?? null,
              }}
              className="h-10 w-10 shrink-0 text-sm"
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">
                {firstName(incomingGame.fromPerson.name)} invited you
              </span>
              <span className="block text-xs text-muted-foreground">
                {gameLabel(incomingGame.gameType)} · Room {incomingGame.roomCode}
              </span>
            </span>
            <button
              type="button"
              onClick={declineGameInvite}
              className="min-h-10 rounded-full px-3 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted tap"
            >
              Pass
            </button>
            <button
              type="button"
              onClick={() => void acceptGameInvite()}
              disabled={busy}
              className="flex min-h-10 items-center gap-1.5 rounded-full bg-primary px-3.5 text-xs font-semibold text-primary-foreground disabled:opacity-60 tap"
            >
              <Gamepad2 className="h-3.5 w-3.5" aria-hidden />
              Join
            </button>
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}
