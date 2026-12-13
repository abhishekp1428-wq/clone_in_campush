import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Check, Sparkles } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { Avatar } from "@/components/campus/Avatar";
import { ActivityShell } from "@/components/duo/activities/ActivityShell";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { useDeck } from "@/hooks/useDeck";
import { thisOrThatQuestion } from "@/lib/activities";
import { agreements, firstName, verdict } from "@/lib/campus";
import { SPRING } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { useToast } from "@/components/ui/use-toast";
import {
  campusService,
  chatRequestService,
  discoveryService,
  realtime,
  type CampusGame,
  type GameRound,
} from "@/services";
import type { ProfileId } from "@/types";
import { describeError, isApiError } from "@/services/api";

/** How long a revealed round stays up before the next question. */
const REVEAL_MS = 1900;
/** A re-read while waiting, in case a live update was missed. */
const POLL_MS = 4000;

type Loaded =
  | { state: "loading" }
  | { state: "gone"; message: string }
  | { state: "ready"; game: CampusGame };

/**
 * A live game of This or That with someone from the Campus feed. Both pick,
 * neither sees the other's pick until both are in, five rounds, done. The game
 * exists only while it's played: nothing is saved, and once it's over it's gone.
 */
export default function CampusGamePage() {
  const { gameId = "" } = useParams();
  const navigate = useNavigate();
  const reduce = useReducedMotion();
  const [loaded, setLoaded] = useState<Loaded>({ state: "loading" });
  const deck = useDeck("this_or_that");
  const [revealing, setRevealing] = useState<GameRound | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const seen = useRef<number | null>(null);
  const revealTimer = useRef<number | undefined>(undefined);
  // The newest read asked for. A live update, the poll and a pick can all be in
  // flight, and an older answer landing last would put a finished round back.
  const asked = useRef(0);
  const [asking, setAsking] = useState(false);
  const [sending, setSending] = useState(false);
  const { toast } = useToast();

  const apply = useCallback((game: CampusGame) => {
    if (seen.current !== null && game.results.length < seen.current) return;
    // A round revealed since the last look gets its moment before the next question.
    if (seen.current !== null && game.results.length > seen.current) {
      const latest = game.results[game.results.length - 1] ?? null;
      setRevealing(latest);
      window.clearTimeout(revealTimer.current);
      revealTimer.current = window.setTimeout(() => setRevealing(null), REVEAL_MS);
    }
    seen.current = game.results.length;
    setLoaded({ state: "ready", game });
  }, []);

  const refresh = useCallback(
    async (signal?: AbortSignal) => {
      asked.current += 1;
      const ticket = asked.current;
      try {
        const game = await campusService.game(gameId, signal);
        if (ticket === asked.current) apply(game);
      } catch (error) {
        if (signal?.aborted) return;
        if (isApiError(error) && (error.status === 404 || error.status === 410)) {
          setLoaded({ state: "gone", message: "This game has ended." });
        } else {
          setProblem(describeError(error));
        }
      }
    },
    [apply, gameId],
  );

  useEffect(() => {
    const controller = new AbortController();
    void refresh(controller.signal);
    return () => {
      controller.abort();
      window.clearTimeout(revealTimer.current);
    };
  }, [refresh]);

  useEffect(
    () =>
      realtime.on((event) => {
        if (event.type === "campus:game:updated" && event.gameId === gameId) void refresh();
      }),
    [gameId, refresh],
  );

  const playing = loaded.state === "ready" && loaded.game.status === "playing";
  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => void refresh(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [playing, refresh]);

  const pick = async (choice: number) => {
    if (loaded.state !== "ready") return;
    const { game } = loaded;
    setProblem(null);
    asked.current += 1; // a read already on its way doesn't know about this pick
    setLoaded({ state: "ready", game: { ...game, myPick: choice } });
    try {
      apply(await campusService.pick(game.id, game.round, choice));
    } catch (error) {
      setProblem(describeError(error));
      void refresh();
    }
  };

  const exit = () => {
    if (playing) void campusService.leave(gameId).catch(() => undefined);
    navigate(ROUTES.campus);
  };

  // Their card, at the front of the next deck. A game is a reason to look
  // again at somebody the deck may already have gone past.
  const seeAgain = async () => {
    const game = loaded.state === "ready" ? loaded.game : null;
    if (!game) return;
    try {
      await discoveryService.seeAgain(game.partner.publicId as ProfileId);
      toast({
        title: `${firstName(game.partner.name)} is next in Discover`,
        description: "Their card is waiting at the front of your deck.",
      });
    } catch (error) {
      toast({ title: "Couldn't do that", description: describeError(error) });
    }
  };

  // Asking is paid for by the sender and delivered only if they say yes:
  // nobody buys their way into somebody else's inbox.
  const ask = async (text: string) => {
    setSending(true);
    try {
      await chatRequestService.ask(gameId, text);
      setAsking(false);
      toast({
        title: "Sent",
        description: "They'll see it, and your chat opens if they say yes.",
      });
    } catch (error) {
      toast({ title: "Couldn't send it", description: describeError(error) });
    } finally {
      setSending(false);
    }
  };

  if (loaded.state !== "ready" || !deck.ready) {
    return (
      <ActivityShell title="This or That" room="games" onClose={exit} exitLabel="Back to Campus">
        <div className="m-auto text-center" role="status">
          {loaded.state === "gone" ? (
            <>
              <p className="font-display text-2xl">{loaded.message}</p>
              <p className="mt-2 text-sm text-white/65">Games aren't saved, so there's nothing to go back to.</p>
              <BackButton onClick={exit} />
            </>
          ) : deck.failed ? (
            <>
              <p className="text-sm text-white/70">Couldn't load the questions.</p>
              <button
                type="button"
                onClick={deck.retry}
                className="mt-6 min-h-12 rounded-full bg-paper px-6 text-sm font-semibold text-ink tap"
              >
                Try again
              </button>
            </>
          ) : (
            <p className="text-sm text-white/70">Setting up the game…</p>
          )}
        </div>
      </ActivityShell>
    );
  }

  const { game } = loaded;
  const total = game.questionIds.length;
  const partner = firstName(game.partner.name);
  const over = game.status !== "playing";

  return (
    <>
    <AskToChatSheet
      open={asking}
      partner={partner}
      sending={sending}
      onClose={() => setAsking(false)}
      onSend={(text) => void ask(text)}
    />
    <ActivityShell
      title="This or That"
      room="games"
      step={{ current: Math.min(total, game.round + (over ? 0 : 1)), total }}
      onClose={exit}
      exitLabel={over ? "Back to Campus" : "Leave the game"}
    >
      <p className="mt-4 flex items-center justify-center gap-2 text-xs text-white/70">
        <Avatar person={game.partner} className="h-6 w-6 text-[0.77rem]" />
        You &amp; {partner}
      </p>

      <AnimatePresence mode="wait">
        {revealing ? (
          <Reveal key={`reveal-${revealing.questionId}`} round={revealing} partner={partner} />
        ) : game.status === "finished" ? (
          <Finished
            key="finished"
            game={game}
            partner={partner}
            onDone={exit}
            onSeeAgain={() => void seeAgain()}
            onAsk={() => setAsking(true)}
          />
        ) : game.status === "left" ? (
          <motion.div
            key="left"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="m-auto text-center"
          >
            <p className="font-display text-2xl">
              {game.leftBy === "me" ? "You left the game." : `${partner} left the game.`}
            </p>
            <p className="mt-2 text-sm text-white/65">Nothing was saved. It's like it never happened.</p>
            <BackButton onClick={exit} />
          </motion.div>
        ) : (
          <Question
            key={`round-${game.round}`}
            game={game}
            partner={partner}
            reduce={Boolean(reduce)}
            onPick={(choice) => void pick(choice)}
          />
        )}
      </AnimatePresence>

      {problem && (
        <p role="alert" className="mt-4 text-center text-xs font-medium text-destructive">
          {problem}
        </p>
      )}
    </ActivityShell>
    </>
  );
}

/**
 * Writing the ask. One message, priced like any other, and it waits: the
 * person it is addressed to decides whether it is ever delivered.
 */
function AskToChatSheet({
  open,
  partner,
  sending,
  onClose,
  onSend,
}: {
  open: boolean;
  partner: string;
  sending: boolean;
  onClose: () => void;
  onSend: (text: string) => void;
}) {
  const [text, setText] = useState("");
  return (
    <BottomSheet open={open} onClose={onClose} title={`Ask ${partner} to chat`}>
      <p className="text-sm leading-relaxed text-muted-foreground">
        They'll see what you write and can say yes or no. Your chat opens only
        if they say yes, and this uses one of your messages either way.
      </p>
      <textarea
        rows={3}
        value={text}
        maxLength={300}
        onChange={(event) => setText(event.target.value)}
        placeholder={`Say something to ${partner}…`}
        aria-label={`Your message to ${partner}`}
        className="field-paper mt-3 w-full resize-none rounded-2xl px-3.5 py-2.5 text-base outline-hidden"
      />
      <button
        type="button"
        disabled={!text.trim() || sending}
        onClick={() => onSend(text.trim())}
        className="mt-3 min-h-12 w-full rounded-full bg-primary text-sm font-semibold text-ink transition-opacity disabled:opacity-50 tap"
      >
        {sending ? "Sending…" : "Send it"}
      </button>
    </BottomSheet>
  );
}

function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="mt-6 min-h-12 rounded-full bg-paper px-6 text-sm font-semibold text-ink tap"
    >
      Back to Campus
    </button>
  );
}

function Question({
  game,
  partner,
  reduce,
  onPick,
}: {
  game: CampusGame;
  partner: string;
  reduce: boolean;
  onPick: (choice: number) => void;
}) {
  const question = thisOrThatQuestion(game.questionIds[game.round] ?? "");
  if (!question) {
    return <p className="m-auto text-sm text-white/70">This question didn't load.</p>;
  }
  const picked = game.myPick;
  return (
    <motion.div
      initial={reduce ? { opacity: 0 } : { opacity: 0, x: 40 }}
      animate={{ opacity: 1, x: 0 }}
      exit={reduce ? { opacity: 0 } : { opacity: 0, x: -40 }}
      transition={SPRING.soft}
      className="flex flex-1 flex-col justify-center"
    >
      <h2 className="text-center font-display text-[2rem] leading-tight">{question.prompt}</h2>
      <div className="mt-8 grid gap-3">
        {question.options.map((option, index) => {
          const mine = picked === index;
          return (
            <motion.button
              key={option.label}
              type="button"
              onClick={() => onPick(index)}
              disabled={picked !== null}
              data-testid="game-option"
              whileTap={reduce || picked !== null ? undefined : { scale: 0.97 }}
              animate={picked === null ? { opacity: 1 } : { opacity: mine ? 1 : 0.4 }}
              aria-pressed={mine}
              className={cn(
                "flex min-h-16 items-center justify-between rounded-[1.25rem] px-5 text-left text-lg font-semibold transition-colors",
                mine ? "bg-paper text-ink" : "bg-white/10 text-white hover:bg-white/15",
              )}
            >
              {option.label}
              {mine && <Check className="h-5 w-5 text-primary" aria-hidden />}
            </motion.button>
          );
        })}
      </div>
      <p className="mt-6 flex min-h-6 items-center justify-center gap-2 text-sm text-white/70" aria-live="polite">
        {picked !== null ? (
          <>
            Waiting for {partner}
            <span className="flex gap-1" aria-hidden>
              {[0, 1, 2].map((dot) => (
                <motion.span
                  key={dot}
                  className="h-1.5 w-1.5 rounded-full bg-white/70"
                  animate={reduce ? undefined : { opacity: [0.3, 1, 0.3] }}
                  transition={{ duration: 1.1, repeat: Infinity, delay: dot * 0.18 }}
                />
              ))}
            </span>
          </>
        ) : game.theyPicked ? (
          <>
            <Check className="h-4 w-4 text-gold" aria-hidden /> {partner} has picked. Your turn.
          </>
        ) : (
          "Pick one. Neither of you sees the other's answer until both are in."
        )}
      </p>
    </motion.div>
  );
}

function Reveal({ round, partner }: { round: GameRound; partner: string }) {
  const question = thisOrThatQuestion(round.questionId);
  const same = round.mine === round.theirs;
  const label = (index: number) => question?.options[index]?.label ?? "";
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.94 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.98 }}
      transition={SPRING.soft}
      className="m-auto w-full text-center"
      role="status"
    >
      <motion.span
        initial={{ scale: 0.4, rotate: -20 }}
        animate={{ scale: 1, rotate: 0 }}
        transition={{ type: "spring", stiffness: 420, damping: 16 }}
        className={cn(
          "mx-auto flex h-14 w-14 items-center justify-center rounded-full",
          same ? "bg-gold text-foreground" : "bg-white/15 text-white",
        )}
      >
        <Sparkles className="h-6 w-6" aria-hidden />
      </motion.span>
      <p className="mt-4 font-display text-3xl">{same ? "Same pick!" : "Different picks"}</p>
      <div className="mt-6 grid grid-cols-2 gap-3 text-left">
        <div className="rounded-2xl bg-white/10 p-4">
          <p className="text-[0.77rem] uppercase tracking-wider text-white/55">You</p>
          <p className="mt-1 font-semibold">{label(round.mine)}</p>
        </div>
        <div className="rounded-2xl bg-white/10 p-4">
          <p className="text-[0.77rem] uppercase tracking-wider text-white/55">{partner}</p>
          <p className="mt-1 font-semibold">{label(round.theirs)}</p>
        </div>
      </div>
    </motion.div>
  );
}

function Finished({
  game,
  partner,
  onDone,
  onSeeAgain,
  onAsk,
}: {
  game: CampusGame;
  partner: string;
  onSeeAgain: () => void;
  onAsk: () => void;
  onDone: () => void;
}) {
  const same = agreements(game.results);
  const total = game.results.length;
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={SPRING.soft}
      className="flex flex-1 flex-col"
    >
      <div className="mt-8 text-center">
        <p className="font-display text-[3.5rem] leading-none tabular-nums">
          {same}
          <span className="text-white/45">/{total}</span>
        </p>
        <p className="mt-2 text-sm text-white/70">picks the same as {partner}</p>
        <p className="mt-3 font-display text-xl">{verdict(same, total)}</p>
      </div>
      <ul className="mt-6 space-y-2">
        {game.results.map((round, index) => {
          const question = thisOrThatQuestion(round.questionId);
          const match = round.mine === round.theirs;
          return (
            <motion.li
              key={round.questionId}
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ ...SPRING.soft, delay: 0.15 + index * 0.06 }}
              className="flex items-center gap-3 rounded-2xl bg-white/8 px-4 py-3 text-sm"
            >
              <span
                className={cn("h-2 w-2 shrink-0 rounded-full", match ? "bg-gold" : "bg-white/30")}
                aria-hidden
              />
              <span className="min-w-0 flex-1 truncate">
                {question?.options[round.mine]?.label}
                <span className="text-white/45"> · </span>
                <span className="text-white/70">{question?.options[round.theirs]?.label}</span>
              </span>
              <span className="sr-only">{match ? "Same" : "Different"}</span>
            </motion.li>
          );
        })}
      </ul>
      <p className="mt-6 text-center text-xs text-white/60">
        This game isn't saved anywhere: no scores, no history. Once you leave, it's gone.
      </p>
      {/* A game is the one place two students who have not matched actually do
          something together. These are the two things worth doing next: find
          them in Discover, or ask them — which they have to say yes to. */}
      <div className="mt-6 flex flex-col items-center gap-2.5">
        <button
          type="button"
          onClick={onAsk}
          className="min-h-12 w-full max-w-xs rounded-full bg-primary px-6 text-sm font-semibold text-ink tap"
        >
          Ask {partner} to chat
        </button>
        <button
          type="button"
          onClick={onSeeAgain}
          className="min-h-12 w-full max-w-xs rounded-full bg-white/12 px-6 text-sm font-semibold tap"
        >
          See {partner} in Discover
        </button>
        <button
          type="button"
          onClick={onDone}
          className="min-h-11 px-6 text-sm font-medium text-white/70 tap"
        >
          Back to Campus
        </button>
      </div>
    </motion.div>
  );
}
