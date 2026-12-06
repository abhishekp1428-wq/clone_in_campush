import { motion, useReducedMotion } from "framer-motion";
import { Circle, Heart, Loader2 } from "lucide-react";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { Rise } from "@/components/motion/Rise";
import { PaymentProgress } from "@/components/plan/PaymentProgress";
import { SwapPacks } from "@/components/plan/SwapPacks";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { InlineError, PageError } from "@/components/ui/Feedback";
import { Stub } from "@/components/ui/Stub";
import { useToast } from "@/components/ui/use-toast";
import { usePlanPurchase } from "@/hooks/usePlanPurchase";
import { canPurchaseHere } from "@/lib/platform";
import { campusDay } from "@/lib/date";
import { cardVariantFor } from "@/lib/discovery";
import { SPRING } from "@/lib/motion";
import { whySummary } from "@/lib/sharedContext";
import { cn } from "@/lib/utils";
import { discoveryService, type DiscoveryCard } from "@/services";
import { describeError, isApiError } from "@/services/api";
import { useApp } from "@/state/useApp";
import type { PickMissing, PickState, PlanId, SetMeUpPick } from "@/types";
import { ProfileCardFace } from "./ProfileCardFace";

/** The reveal: a line every 700ms, then the card lands; about 3.2s in all (≤ 4s). */
const LINE_GAP_MS = 700;
const LAND_MS = 3 * LINE_GAP_MS + 500;
/** Each word of a line arrives this long after the one before, as if typed. */
const WORD_STAGGER_S = 0.018;
/** The stub stamps on once the card has nearly settled. */
const STAMP_DELAY_MS = 280;
/** Lines shown once the reveal is over; one more stage is the card landing. */
const LINE_COUNT = 4;
const LANDED = LINE_COUNT + 1;

const CHECKLIST: Record<PickMissing, string> = {
  photos: "Add a third photo",
  bio: "Write a bio of a few lines",
  prompts: "Answer 2 prompts",
};

const NOBODY = "Nobody new fits right now. Your pick is still yours: try again when more of campus joins.";
const CHANGED = "Your pick changed while this was open.";
/** The one plan that sets you up every day (the server's pick period decides; this only words the upsell). */
const DAILY_PLAN: PlanId = "crush_plus_monthly";

type Phase =
  | { step: "reading" }
  | { step: "picking" }
  | { step: "failed"; retry: "read" | "pick"; message: string }
  /** `fresh`: the server made this pick just now, so the reveal plays. */
  | { step: "shown"; state: PickState; fresh: boolean };

interface SetMeUpProps {
  open: boolean;
  onClose: () => void;
  /** The pick was liked (or it made a match): Discover takes it out of the deck, and plays the Match Moment. */
  onLiked: (card: DiscoveryCard, outcome: "liked" | "matched") => void;
}

/**
 * Set me up: one person, picked by the server from what the two of them
 * share. The sheet reads the state once per opening (the server rate-limits
 * reading and picking together); when a pick can be made it asks for it at
 * once, since opening the sheet was the tap. Every number is the server's.
 */
export function SetMeUp({ open, onClose, onLiked }: SetMeUpProps) {
  const reduce = useReducedMotion();
  const navigate = useNavigate();
  const { toast } = useToast();
  const { likeProfile, likeQuota, plan } = useApp();

  const [phase, setPhase] = useState<Phase>({ step: "reading" });
  const [stage, setStage] = useState(1);
  const [likeState, setLikeState] = useState<"idle" | "liking" | "liked">("idle");
  /** The server refused the like for want of swaps. */
  const [refused, setRefused] = useState(false);
  /** The like was refused because the pick changed (the period rolled over) while the sheet was open. */
  const [changed, setChanged] = useState(false);
  /** One key per opening: a retried pick is the same pick. */
  const key = useRef("");
  /**
   * Which opening this is. Every answer checks it before touching the sheet,
   * so a request from an earlier opening (closed, then opened again before it
   * came back) never lands on this one.
   */
  const opening = useRef(0);
  const reading = useRef<AbortController | null>(null);

  // A new opening starts clean in the same render it opens in, so it never
  // shows the last one's card or checklist for a frame. (Closing leaves the
  // content alone: the sheet slides away with it.)
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setPhase({ step: "reading" });
      setStage(1);
      setLikeState("idle");
      setRefused(false);
      setChanged(false);
    }
  }

  const makePick = useCallback(() => {
    const mine = opening.current;
    setPhase({ step: "picking" });
    discoveryService.makePick(key.current).then(
      (state) => {
        if (opening.current === mine) setPhase({ step: "shown", state, fresh: true });
      },
      (error: unknown) => {
        if (opening.current === mine) {
          setPhase({ step: "failed", retry: "pick", message: describeError(error) });
        }
      },
    );
  }, []);

  const read = useCallback(() => {
    reading.current?.abort();
    const controller = new AbortController();
    reading.current = controller;
    const mine = opening.current;
    setPhase({ step: "reading" });
    discoveryService.pickState(controller.signal).then(
      (state) => {
        if (controller.signal.aborted || opening.current !== mine) return;
        if (state.status === "ready") makePick();
        else setPhase({ step: "shown", state, fresh: false });
      },
      (error: unknown) => {
        if (controller.signal.aborted || opening.current !== mine) return;
        setPhase({ step: "failed", retry: "read", message: describeError(error) });
      },
    );
  }, [makePick]);

  // Each opening: one read, and a new key for the pick it may make.
  useEffect(() => {
    if (!open) return;
    opening.current += 1;
    key.current = crypto.randomUUID();
    read();
    return () => {
      // Closing ends this opening: whatever it still has in flight is ignored.
      opening.current += 1;
      reading.current?.abort();
    };
  }, [open, read]);

  const shown = phase.step === "shown" ? phase.state : null;
  const pick = shown?.pick ?? null;
  const fresh = phase.step === "shown" && phase.fresh && pick !== null;
  const playing = fresh && !reduce;

  // The reveal's clock. Without motion (or for a pick made earlier) it's all there at once.
  useEffect(() => {
    if (!playing) return;
    setStage(1);
    const timers = [1, 2, 3].map((i) => window.setTimeout(() => setStage(i + 1), i * LINE_GAP_MS));
    timers.push(window.setTimeout(() => setStage(LANDED), LAND_MS));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [playing]);

  const landed = !playing || stage >= LANDED;
  const liked = likeState === "liked" || pick?.liked === true;
  // Only a paid plan pays a swap for the pick; null remaining is a plan without a ceiling.
  const outOfSwaps =
    pick?.cost === "swap" &&
    (refused || (likeQuota?.remaining != null && likeQuota.remaining <= 0));

  const like = () => {
    if (!pick || likeState !== "idle" || outOfSwaps) return;
    const { card } = pick;
    const mine = opening.current;
    setLikeState("liking");
    likeProfile(card.profile, { source: "pick" }).then(
      (outcome) => {
        const here = opening.current === mine;
        if (outcome === "noLikes") {
          if (here) {
            setRefused(true);
            setLikeState("idle");
          }
          return;
        }
        if (here) setLikeState("liked");
        // Even after the sheet has closed: the server has the like, so Discover
        // still takes them out of the deck and still plays a match.
        onLiked(card, outcome);
      },
      (error: unknown) => {
        const here = opening.current === mine;
        if (here) setLikeState("idle");
        if (isApiError(error) && error.code === "not_your_pick") {
          // The period rolled over (or the plan changed) while the sheet was
          // open: this isn't their pick any more. Read the state again, as a
          // new opening would, with a new key for any pick it makes.
          if (here) {
            setChanged(true);
            key.current = crypto.randomUUID();
            read();
          } else toast({ title: "Couldn't send that like", description: CHANGED });
          return;
        }
        toast({ title: "Couldn't send that like", description: describeError(error) });
      },
    );
  };

  const retry = () => {
    if (phase.step !== "failed") return;
    if (phase.retry === "pick") makePick();
    else read();
  };

  const incomplete = shown?.status === "incomplete";
  const editProfile = () => {
    onClose();
    navigate(ROUTES.editProfile);
  };

  const footer = incomplete ? (
    <button
      type="button"
      onClick={editProfile}
      className="min-h-12 w-full rounded-full bg-primary text-sm font-semibold text-ink tap"
    >
      Edit profile
    </button>
  ) : pick && landed ? (
    <Rise index={0}>
      {liked ? (
        <p className="flex min-h-12 items-center justify-center gap-2 text-sm font-semibold">
          <Heart className="h-4 w-4 fill-primary text-primary" aria-hidden />
          You liked them
        </p>
      ) : (
        <div className="grid grid-cols-2 items-start gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={likeState === "liking"}
            className="min-h-12 rounded-full text-sm font-semibold text-foreground/80 ring-1 ring-border transition hover:bg-muted tap disabled:opacity-60"
          >
            Not now
          </button>
          <div className="flex flex-col items-center">
            <button
              type="button"
              onClick={like}
              disabled={outOfSwaps || likeState === "liking"}
              aria-describedby="set-me-up-cost"
              className="min-h-12 w-full rounded-full bg-primary text-sm font-semibold text-ink tap disabled:opacity-60"
            >
              Like
            </button>
            <p id="set-me-up-cost" className="mt-1.5 text-xs text-muted-foreground">
              {outOfSwaps ? "Out of swaps" : pick.cost === "free" ? "Free" : "Uses 1 swap"}
            </p>
          </div>
        </div>
      )}
    </Rise>
  ) : undefined;

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={incomplete ? "Finish your profile first" : "Set me up"}
      footer={footer}
    >
      {phase.step === "reading" || phase.step === "picking" ? (
        <div className="flex justify-center py-16" role="status">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-hidden />
          <span className="sr-only">
            {phase.step === "reading" ? "Checking your pick…" : "Setting you up…"}
          </span>
        </div>
      ) : phase.step === "failed" ? (
        <PageError message={phase.message} onRetry={retry} />
      ) : shown?.status === "incomplete" ? (
        <Checklist missing={shown.missing} />
      ) : shown?.status === "none" ? (
        <p className="px-4 py-12 text-center text-[1.05rem] leading-snug text-muted-foreground">
          {NOBODY}
        </p>
      ) : (
        <>
          {changed && <p className="mb-4 text-center text-sm text-muted-foreground">{CHANGED}</p>}
          {fresh && pick && (
            <Reveal counts={pick.counts} shown={playing ? Math.min(stage, LINE_COUNT) : LINE_COUNT} typed={playing} />
          )}
          {pick && landed && <PickCard pick={pick} lands={playing} />}
          {!fresh && shown && (
            <NextPick nextAt={shown.nextAt} plan={plan ?? likeQuota?.planId ?? null} onLeave={onClose} />
          )}
          {pick && landed && outOfSwaps && !liked && <SwapOffer onBought={() => setRefused(false)} />}
        </>
      )}
    </BottomSheet>
  );
}

function Checklist({ missing }: { missing: readonly PickMissing[] }) {
  return (
    <>
      <p className="text-[1.05rem] leading-snug text-muted-foreground">
        Set me up works best when there's enough of you to go on.
      </p>
      <ul className="mt-5 space-y-3">
        {missing.map((item) => (
          <li key={item} className="flex items-center gap-3 text-[1.05rem] font-medium">
            <Circle className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
            {CHECKLIST[item]}
          </li>
        ))}
      </ul>
    </>
  );
}

/** A held-back count (under 3, or 0) reads "a few", so a number never points at a person. */
function count(value: number | null, startsLine: boolean): string {
  if (value !== null) return value.toLocaleString("en-IN");
  return startsLine ? "A few" : "a few";
}

function revealLines(counts: SetMeUpPick["counts"]): string[] {
  const [students, interests, intention] = counts;
  return [
    `Looking at ${count(students, false)} students who'd like to see you…`,
    `${count(interests, true)} share some of your interests…`,
    `${count(intention, true)} are here for the same thing you are…`,
    "Your pick.",
  ];
}

/** The campus narrowing down, thought aloud. Earlier lines step back as each new one arrives. */
function Reveal({
  counts,
  shown,
  typed,
}: {
  counts: SetMeUpPick["counts"];
  shown: number;
  typed: boolean;
}) {
  // The live region is in the page, empty, a commit before its first line, so
  // a screen reader announces the lines rather than finding them already there.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const lines = ready ? revealLines(counts).slice(0, shown) : [];
  return (
    <ol className="space-y-1" aria-live="polite">
      {lines.map((line, i) => {
        const last = i === LINE_COUNT - 1;
        const current = i === lines.length - 1;
        return (
          <li
            key={line}
            className={cn(
              last
                ? "pt-1 font-display text-[1.5rem] leading-tight text-foreground"
                : "font-title text-[1.05rem] leading-snug",
              !last && (current ? "text-foreground" : "text-muted-foreground"),
            )}
          >
            {typed ? <Typed text={line} /> : line}
          </li>
        );
      })}
    </ol>
  );
}

/** Words appearing one after another (opacity only), read once by a screen reader. */
function Typed({ text }: { text: string }) {
  const words = text.split(" ");
  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden>
        {words.map((word, i) => (
          <Fragment key={i}>
            <motion.span
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: i * WORD_STAGGER_S, duration: 0.05 }}
            >
              {word}
            </motion.span>
            {i < words.length - 1 && " "}
          </Fragment>
        ))}
      </span>
    </>
  );
}

/** The deck's own card, with a marigold "Your pick" stub stamped across its top edge. */
function PickCard({ pick, lands }: { pick: SetMeUpPick; lands: boolean }) {
  const { profile, signals } = pick.card;
  const [whyOpen, setWhyOpen] = useState(false);
  return (
    <motion.div
      initial={lands ? { opacity: 0, y: 32 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={SPRING.soft}
      // Room above for the half of the stub that overhangs the card.
      className="relative mt-12"
    >
      {/* 13rem grows with the text: capped so it stays inside the sheet at large text sizes. */}
      <div className="absolute -top-11 left-1/2 z-10 w-[min(13rem,calc(100%-2rem))] -translate-x-1/2">
        <div
          className={lands ? "animate-stamp" : "-rotate-3"}
          // Inline, because .animate-stamp's shorthand outranks a delay utility.
          style={lands ? { animationDelay: `${STAMP_DELAY_MS}ms` } : undefined}
        >
          <Stub title="Your pick" line={whySummary(signals)} tone="marigold" className="max-w-none" />
        </div>
      </div>
      {/* `swipe-deck` sizes the card's contents to its height, as in Discover. */}
      <div className="swipe-deck relative h-app-52">
        <ProfileCardFace
          profile={profile}
          signals={signals}
          variant={cardVariantFor(profile, signals)}
          photoIndex={0}
          whyOpen={whyOpen}
          interactive
          onToggleWhy={() => setWhyOpen((value) => !value)}
        />
      </div>
    </motion.div>
  );
}

/**
 * When the next pick comes, from the server's `nextAt` in India time; never a
 * countdown. A plan known not to be daily hears about Crush+ once.
 */
function NextPick({
  nextAt,
  plan,
  onLeave,
}: {
  nextAt: number;
  plan: PlanId | null;
  onLeave: () => void;
}) {
  const upsell = plan !== null && plan !== DAILY_PLAN;
  return (
    <div className="mt-5 text-center">
      <p className="text-sm text-muted-foreground">Your next pick is ready {campusDay(nextAt)}.</p>
      {upsell && (
        <Link
          to={`${ROUTES.plan}?plan=${DAILY_PLAN}`}
          onClick={onLeave}
          className="inline-flex min-h-11 items-center text-sm font-semibold text-primary-ink underline underline-offset-4"
        >
          Crush+ sets you up every day.
        </Link>
      )}
    </div>
  );
}

/** Out of swaps on a paid plan: the add-on packs, as on the Plans screen. */
function SwapOffer({ onBought }: { onBought: () => void }) {
  const { refreshQuota } = useApp();
  const purchase = usePlanPurchase(() => {
    refreshQuota();
    onBought();
  });
  return (
    <>
      <PaymentProgress
        pending={purchase.pending}
        status={purchase.status}
        outcome={purchase.outcome}
        onReopen={purchase.reopen}
        onCancel={purchase.cancel}
        onDismiss={purchase.dismiss}
      />
      <SwapPacks
        onBuy={(packId) => void purchase.buySwaps(packId)}
        busy={purchase.busy}
        startingId={purchase.starting}
        forSale={canPurchaseHere()}
      />
      {purchase.problem && (
        <InlineError title="That didn't go through." detail={purchase.problem} className="mt-4" />
      )}
    </>
  );
}
