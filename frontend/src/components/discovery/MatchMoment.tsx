import { AnimatePresence, motion, useReducedMotion, type TargetAndTransition } from "framer-motion";
import { TearStub } from "@/components/motion/paper";
import { ArrowRight } from "lucide-react";
import { useRef, useState } from "react";
import { MAST_PAD_X, mastNameSize, PASSPORTS, passportCentre } from "@/components/duo/duoHeaderGeometry";
import { MAST_NAME, MAST_SUB } from "@/components/duo/home/Masthead";
import { Photo } from "@/components/ui/Photo";
import { useScrollLock } from "@/hooks/useScrollLock";
import { andYouSince } from "@/lib/duo";
import { EASE_OUT_QUINT, SPRING } from "@/lib/motion";
import { sharedChips, type SharedSignal } from "@/lib/sharedContext";
import type { DiscoveryProfile } from "@/types";

/** Photo diameter in the Match Moment (px), and its white ring (`ring-4`). */
const PHOTO_SIZE = 104;
const RING = 4;
/** How long the hand-off into the Duo takes (ms). */
const LEAVE_MS = 520;
const PARTICLES = 8;

interface MatchMomentProps {
  profile: DiscoveryProfile | null;
  viewerPhoto: string | undefined;
  viewerName: string;
  signals: readonly SharedSignal[];
  /** The viewer's first-ever match: say what a Duo is. */
  firstMatch: boolean;
  /** Called once the photos have moved into place; open the Duo here. */
  onStartDuo: () => void;
  onKeepDiscovering: () => void;
}

/** The moment two people like each other: special, but quiet about it. */
export function MatchMoment(props: MatchMomentProps) {
  return (
    <AnimatePresence>
      {props.profile && <Moment key={props.profile.id} {...props} profile={props.profile} />}
    </AnimatePresence>
  );
}

function Moment({
  profile,
  viewerPhoto,
  viewerName,
  signals,
  firstMatch,
  onStartDuo,
  onKeepDiscovering,
}: MatchMomentProps & { profile: DiscoveryProfile }) {
  const reduce = useReducedMotion();
  useScrollLock(true);
  const rootRef = useRef<HTMLDivElement>(null);
  const probeRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLDivElement>(null);
  const photoRefs = [useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null)] as const;
  const [targets, setTargets] = useState<[TargetAndTransition, TargetAndTransition] | null>(
    null,
  );
  const leaving = targets !== null;

  const chips = sharedChips(signals, 3);
  const [top] = signals;

  const start = () => {
    if (leaving) return;
    const root = rootRef.current?.getBoundingClientRect();
    const topPad = probeRef.current?.offsetHeight ?? 12;
    // Where the masthead's photos sit depends on how many lines the name takes.
    const titleHeight = titleRef.current?.offsetHeight ?? 0;
    const moveTo = (index: 0 | 1): TargetAndTransition => {
      const rect = photoRefs[index].current?.getBoundingClientRect();
      if (!root || !rect || reduce) return { opacity: 0 };
      const target = passportCentre(index, topPad, root.width, titleHeight);
      const passport = PASSPORTS[index];
      return {
        x: root.left + target.x - (rect.left + rect.width / 2),
        y: root.top + target.y - (rect.top + rect.height / 2),
        // The white ring becomes the passport photo's paper border.
        scale: passport.width / (PHOTO_SIZE + 2 * RING),
        rotate: passport.rotate,
        // Stated, or framer returns a value left out of `animate` to `initial` (0)
        // and the photos fade away mid-flight instead of arriving.
        opacity: 1,
        transition: { duration: LEAVE_MS / 1000, ease: EASE_OUT_QUINT },
      };
    };
    setTargets([moveTo(0), moveTo(1)]);
    window.setTimeout(onStartDuo, reduce ? 150 : LEAVE_MS);
  };

  const photo = (index: 0 | 1, src: string | undefined, alt: string) => (
    <motion.div
      ref={photoRefs[index]}
      initial={reduce ? { opacity: 0 } : { opacity: 0, x: index === 0 ? -90 : 90, scale: 0.85 }}
      animate={
        targets?.[index] ?? {
          opacity: 1,
          x: 0,
          scale: 1,
          transition: { ...SPRING.soft, delay: 0.12 },
        }
      }
      // The partner's photo lands in front, as their passport photo sits on the Duo home.
      className={index === 0 ? "relative z-11 rounded-full" : "relative z-10 rounded-full"}
      style={{ width: PHOTO_SIZE, height: PHOTO_SIZE }}
    >
      <Photo
        src={src}
        alt={alt}
        frameClassName="h-full w-full rounded-full ring-4 ring-white/85 shadow-2xl"
      />
    </motion.div>
  );

  return (
    <motion.div
      ref={rootRef}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.2 } }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="match-title"
      className="fixed inset-0 z-60 overflow-hidden"
    >
      <div ref={probeRef} className="pointer-events-none absolute h-[max(0.75rem,env(safe-area-inset-top))]" aria-hidden />
      {/* The Duo home's name and the line under it, set unseen at the same width, to measure. */}
      <div
        ref={titleRef}
        className="pointer-events-none invisible absolute inset-x-0 top-0 mx-auto max-w-md @container"
        style={{ paddingInline: MAST_PAD_X }}
        aria-hidden
      >
        <p className={MAST_NAME} style={{ fontSize: mastNameSize(profile.name) }}>
          {profile.name}
        </p>
        {/* A match made just now was made today. */}
        <p className={MAST_SUB}>{andYouSince(0, 0)}</p>
      </div>
      {/* The rani field opens out of the Like button, down where the thumb is. */}
      <motion.div
        className="absolute inset-0 bg-primary"
        initial={reduce ? { opacity: 0 } : { clipPath: "circle(3% at 50% 86%)" }}
        animate={reduce ? { opacity: 1 } : { clipPath: "circle(130% at 50% 86%)" }}
        transition={{ duration: 0.55, ease: EASE_OUT_QUINT }}
      />
      {/* The Duo's warmer light takes over as the photos move into its header. */}
      <motion.div
        className="duo-atmosphere absolute inset-0"
        initial={{ opacity: 0 }}
        animate={{ opacity: leaving ? 1 : 0 }}
        transition={{ duration: 0.45, ease: "easeOut" }}
        aria-hidden
      />

      <div className="relative flex h-full flex-col items-center justify-center px-7 text-center text-ink">
        <div className="relative flex items-center gap-11">
          {photo(0, profile.photos[0], profile.name)}
          {photo(1, viewerPhoto, viewerName || "You")}

          {/* The connection between them. */}
          <motion.svg
            viewBox="0 0 44 4"
            className="pointer-events-none absolute left-1/2 top-1/2 h-1 w-11 -translate-x-1/2 -translate-y-1/2"
            animate={{ opacity: leaving ? 0 : 1 }}
            aria-hidden
          >
            <motion.path
              d="M1 2 H43"
              stroke="hsl(var(--ink))"
              strokeOpacity={0.75}
              strokeWidth={2}
              strokeLinecap="round"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 0.45, delay: reduce ? 0 : 0.55, ease: "easeOut" }}
            />
          </motion.svg>
          <motion.span
            className="absolute left-1/2 top-1/2 z-20 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink"
            initial={{ scale: 0 }}
            animate={{ scale: leaving ? 0 : 1 }}
            transition={{ ...SPRING.soft, delay: leaving ? 0 : reduce ? 0 : 0.85 }}
            aria-hidden
          />
          {!reduce &&
            Array.from({ length: PARTICLES }, (_, i) => {
              const angle = (i / PARTICLES) * Math.PI * 2;
              return (
                <motion.span
                  key={i}
                  className="absolute left-1/2 top-1/2 h-1 w-1 rounded-full bg-ink/80"
                  initial={{ opacity: 0, x: 0, y: 0 }}
                  animate={{
                    opacity: [0, 0.9, 0],
                    x: Math.cos(angle) * 58,
                    y: Math.sin(angle) * 58,
                  }}
                  transition={{ duration: 1.1, delay: 0.9, ease: "easeOut" }}
                  aria-hidden
                />
              );
            })}
        </div>

        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.5, ease: EASE_OUT_QUINT }}
          className="mt-7"
        >
          <motion.h1 id="match-title" animate={{ opacity: leaving ? 0 : 1 }} transition={{ duration: 0.18 }} className="font-display text-[2.6rem] leading-none">
            You matched.
          </motion.h1>
          {chips.length >= 2 ? (
            <>
              <motion.p
                animate={{ opacity: leaving ? 0 : 1 }}
                transition={{ duration: 0.14 }}
                className="mt-4 text-[1rem] font-medium"
              >
                {chips.length} things brought you here.
              </motion.p>
              <motion.ul
                animate={{ opacity: leaving ? 0 : 1 }}
                transition={{ duration: 0.14 }}
                className="mt-3 flex flex-wrap justify-center gap-2"
              >
                {chips.map((chip, i) => (
                  <motion.li
                    key={chip}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: reduce ? 0 : 0.8 + i * 0.08 }}
                    className="rounded-full bg-paper px-3.5 py-1.5 text-[0.95rem] font-semibold"
                  >
                    {chip}
                  </motion.li>
                ))}
              </motion.ul>
            </>
          ) : (
            <p className="mx-auto mt-4 max-w-xs text-[1.05rem] font-medium leading-snug">
              {top ? top.sentence : "You both said yes. That's a good start."}
            </p>
          )}
          <TearStub
            title="Admit two"
            line={`Your Duo with ${profile.name}`}
            torn={leaving}
            duration={LEAVE_MS / 1000}
            className="mx-auto mt-5 -rotate-2"
          />
          {firstMatch && (
            <p className="mx-auto mt-4 max-w-[18rem] text-[1rem] font-medium leading-snug">
              It's where you can talk, play, listen or plan something together.
            </p>
          )}
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={leaving ? { opacity: 0 } : { opacity: 1, y: 0 }}
          transition={{ duration: leaving ? 0.15 : 0.4, delay: leaving ? 0 : 0.9 }}
          className="mt-6 flex w-full max-w-xs flex-col gap-1"
        >
          <button
            type="button"
            onClick={start}
            autoFocus
            className="flex min-h-14 items-center justify-center gap-2 rounded-full bg-ink text-[1.05rem] font-semibold text-paper transition hover:brightness-125 tap"
          >
            Start your Duo <ArrowRight className="h-4 w-4" aria-hidden />
          </button>
          <button
            type="button"
            onClick={onKeepDiscovering}
            disabled={leaving}
            className="min-h-12 rounded-full text-[1rem] font-semibold underline underline-offset-4"
          >
            Keep discovering
          </button>
        </motion.div>
      </div>
    </motion.div>
  );
}
