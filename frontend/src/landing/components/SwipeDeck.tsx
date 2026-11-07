import {
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
  type MotionValue,
  type PanInfo,
} from "framer-motion";
import { Heart, RotateCcw, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import { cn } from "@/lib/utils";
import { PaperPortrait } from "../art/PaperPortrait";
import { SAMPLE_PROFILES, type SampleProfile } from "../data";
import { SPRINGS } from "../tokens";
import { TearStub } from "@/components/motion/paper";
import { GetAppButton } from "./GetApp";
import { SampleTag, Tape } from "./Paper";

/** How far a card has to travel, or how fast, before it counts as a decision. */
const THROW_DISTANCE = 96;
const THROW_SPEED = 520;

function CardFace({ profile }: { profile: SampleProfile }) {
  return (
    <>
      <div className="relative min-h-0 flex-1 overflow-hidden">
        <PaperPortrait person={profile.id} label={profile.drawing} />
        <SampleTag className="absolute left-3 top-3" />
      </div>
      <div className="shrink-0 bg-paper px-4 pb-4 pt-3 text-ink">
        <p className="flex items-baseline gap-2">
          <span className="font-display text-[1.65rem] leading-none">{profile.name}</span>
          <span className="text-[1.1rem] font-semibold">{profile.age}</span>
        </p>
        <p className="mt-1.5 truncate text-[1rem] font-semibold leading-tight">{profile.reasons[0]}</p>
        <p className="truncate text-[0.95rem] leading-tight text-ink/75">{profile.prompt.answer}</p>
      </div>
    </>
  );
}

interface TopCardProps {
  profile: SampleProfile;
  onDecide: (like: boolean) => void;
  /** Bumped by the buttons below: the card throws itself. */
  throwing: "like" | "pass" | null;
  /** How far the card has travelled, shared with the card rising behind it. */
  x: MotionValue<number>;
}

function TopCard({ profile, onDecide, throwing, x }: TopCardProps) {
  const reduce = useReducedMotion();
  // Paper pivots around the fingers holding it: grab it low and the top swings out.
  const grip = useRef(1);
  const rotate = useTransform(x, (value) => (value / 300) * 14 * grip.current);
  const likeStamp = useTransform(x, [24, 110], [0, 1]);
  const passStamp = useTransform(x, [-110, -24], [1, 0]);

  const fly = useCallback(
    (like: boolean) => {
      if (reduce) return onDecide(like);
      void animate(x, like ? 620 : -620, { duration: 0.32, ease: [0.4, 0, 1, 1] }).then(() =>
        onDecide(like),
      );
    },
    [onDecide, reduce, x],
  );

  // The buttons below ask for the same throw a finger would make.
  useEffect(() => {
    if (throwing) fly(throwing === "like");
  }, [fly, throwing]);

  const onDragEnd = (_: unknown, info: PanInfo) => {
    const far = Math.abs(info.offset.x) > THROW_DISTANCE;
    const fast = Math.abs(info.velocity.x) > THROW_SPEED;
    if (far || fast) fly(info.offset.x > 0);
    else void animate(x, 0, SPRINGS.sheet);
  };

  return (
    <motion.article
      aria-label={`Sample card: ${profile.name}, ${profile.age}. ${profile.reasons.join(". ")}.`}
      className="absolute inset-0 flex cursor-grab touch-pan-y select-none flex-col overflow-hidden rounded-[1.1rem] bg-paper card-shadow active:cursor-grabbing"
      style={{ x, rotate }}
      onPointerDown={(event) => {
        const card = event.currentTarget.getBoundingClientRect();
        grip.current = event.clientY > card.top + card.height / 2 ? -1 : 1;
      }}
      drag={throwing ? false : "x"}
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.9}
      dragMomentum={false}
      onDragEnd={onDragEnd}
    >
      <CardFace profile={profile} />
      <motion.span
        aria-hidden
        style={{ opacity: likeStamp }}
        className="font-shout absolute left-4 top-14 -rotate-12 rounded-md border-4 border-primary px-3 pb-0.5 pt-1.5 text-[2.3rem] uppercase leading-none text-primary"
      >
        Like
      </motion.span>
      <motion.span
        aria-hidden
        style={{ opacity: passStamp }}
        className="font-shout absolute right-4 top-14 rotate-12 rounded-md border-4 border-paper bg-ink/70 px-3 pb-0.5 pt-1.5 text-[2.3rem] uppercase leading-none text-paper"
      >
        Pass
      </motion.span>
    </motion.article>
  );
}

function Mutual({
  profile,
  onKeepGoing,
}: {
  profile: SampleProfile;
  onKeepGoing: () => void;
}) {
  const [torn, setTorn] = useState(false);

  // "Admit two" tears in half, then the page carries on down to the Duo.
  const seeDuo = (event: MouseEvent) => {
    event.preventDefault();
    setTorn(true);
    window.setTimeout(() => document.getElementById("duo")?.scrollIntoView(), 460);
  };

  return (
    <motion.div
      role="status"
      initial={{ opacity: 0, scale: 0.94, rotate: -1.5 }}
      animate={{ opacity: 1, scale: 1, rotate: 0 }}
      transition={SPRINGS.sheet}
      className="absolute inset-0 z-20 flex flex-col items-center overflow-hidden rounded-[1.1rem] bg-primary px-5 pb-4 pt-5 text-center text-ink card-shadow"
    >
      <div className="relative flex h-[34%] min-h-0 w-full items-center justify-center">
        <span className="h-full w-[38%] -rotate-3 overflow-hidden rounded-lg ring-[3px] ring-white">
          <PaperPortrait person="shashank" />
        </span>
        <span className="-ml-3 h-full w-[38%] rotate-3 overflow-hidden rounded-lg ring-[3px] ring-white">
          <PaperPortrait person={profile.id} flip />
        </span>
      </div>
      <p className="mt-3 font-display text-[2.3rem] leading-none">It's mutual.</p>
      <motion.span
        initial={{ y: -14, opacity: 0, rotate: -3 }}
        animate={{ y: 0, opacity: 1, rotate: -2 }}
        transition={{ ...SPRINGS.sticker, delay: 0.25 }}
        className="mt-3 block w-full"
      >
        <TearStub title="Admit two" line={`Your Duo with ${profile.name}`} torn={torn} className="mx-auto" />
      </motion.span>
      <p className="mt-3 text-[0.95rem] font-medium leading-tight">
        Here, everyone likes you back. Real life takes a little longer.
      </p>
      <div className="mt-auto flex w-full items-center justify-center gap-5 pt-2">
        <a
          href="#duo"
          onClick={seeDuo}
          className="inline-flex min-h-11 items-center rounded-full bg-ink px-5 text-[1rem] font-semibold text-paper outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:ring-offset-primary"
        >
          See the Duo
        </a>
        <button
          type="button"
          onClick={onKeepGoing}
          className="min-h-11 text-[1rem] font-semibold underline underline-offset-4"
        >
          Keep going
        </button>
      </div>
    </motion.div>
  );
}

function Finished({ onAgain }: { onAgain: () => void }) {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center rounded-[1.1rem] bg-marigold px-6 text-center text-ink card-shadow">
      <p className="font-display text-[2.2rem] leading-[1.05]">That's the whole sample.</p>
      <p className="mt-3 text-[1.05rem] font-medium leading-snug">
        The real ones are on your campus, and they aren't drawn.
      </p>
      <GetAppButton tone="ink" className="mt-5" />
      <button
        type="button"
        onClick={onAgain}
        className="mt-2 inline-flex min-h-11 items-center gap-1.5 text-[1rem] font-semibold underline underline-offset-4"
      >
        <RotateCcw className="h-4 w-4" aria-hidden />
        Start over
      </button>
    </div>
  );
}

/**
 * The hero's proof: the actual gesture, on sample cards. It's a demonstration of
 * how Discover feels and nothing more: no request goes anywhere, nothing is
 * kept, and every card says it's a sample. Buttons do what a swipe does, so it
 * works without a finger or a mouse.
 */
export function SwipeDeck({ className }: { className?: string }) {
  const [index, setIndex] = useState(0);
  const [mutual, setMutual] = useState<SampleProfile | null>(null);
  const [throwing, setThrowing] = useState<"like" | "pass" | null>(null);

  const profile = SAMPLE_PROFILES[index];
  const next = SAMPLE_PROFILES[index + 1];

  // The card behind rises to meet the gap as the top one is pulled away.
  const x = useMotionValue(0);
  const away = useTransform(x, (value) => Math.min(1, Math.abs(value) / 180));
  const nextScale = useTransform(away, [0, 1], [0.95, 1]);
  const nextY = useTransform(away, [0, 1], [12, 0]);
  const nextRotate = useTransform(away, [0, 1], [2.2, 0]);

  const decide = useCallback(
    (like: boolean) => {
      setThrowing(null);
      if (like && profile) setMutual(profile);
      x.set(0);
      setIndex((i) => i + 1);
    },
    [profile, x],
  );

  const busy = throwing !== null || mutual !== null || !profile;

  return (
    <div className={cn("relative mx-auto w-full max-w-[21.5rem]", className)}>
      <div className="relative">
        <Tape />
        <div className="relative aspect-[4/5.35] w-full">
          {next && (
            <motion.div
              aria-hidden
              className="absolute inset-0 flex flex-col overflow-hidden rounded-[1.1rem] bg-paper"
              style={{ scale: nextScale, y: nextY, rotate: nextRotate }}
            >
              <CardFace profile={next} />
            </motion.div>
          )}
          {profile ? (
            <TopCard key={profile.id} profile={profile} onDecide={decide} throwing={throwing} x={x} />
          ) : (
            <Finished
              onAgain={() => {
                setIndex(0);
                setMutual(null);
              }}
            />
          )}
          {mutual && <Mutual profile={mutual} onKeepGoing={() => setMutual(null)} />}
        </div>
      </div>

      <div className="mt-6 flex items-center justify-center gap-4">
        <button
          type="button"
          aria-label="Pass on this sample card"
          disabled={busy}
          onClick={() => setThrowing("pass")}
          className="flex h-14 w-14 items-center justify-center rounded-full bg-ink text-paper outline-none transition-transform active:scale-95 disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:ring-offset-primary"
        >
          <X className="h-6 w-6" aria-hidden />
        </button>
        <p className="w-[7.5rem] text-center text-[0.95rem] font-semibold leading-tight text-ink">
          Swipe it. It's only a sample.
        </p>
        <button
          type="button"
          aria-label="Like this sample card"
          disabled={busy}
          onClick={() => setThrowing("like")}
          className="flex h-14 w-14 items-center justify-center rounded-full bg-paper text-primary outline-none transition-transform active:scale-95 disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:ring-offset-primary"
        >
          <Heart className="h-6 w-6 fill-current" aria-hidden />
        </button>
      </div>
    </div>
  );
}
