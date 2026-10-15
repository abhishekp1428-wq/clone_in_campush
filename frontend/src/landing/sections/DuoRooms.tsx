import { AnimatePresence, motion, useInView, useReducedMotion } from "framer-motion";
import { BookHeart, Lock, RotateCcw, Sparkles } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { ROOM_ICONS, ROOM_TONES } from "@/components/duo/icons";
import { cn } from "@/lib/utils";
import { Face } from "../components/Face";
import { PARTNER, ROOM_DEMOS, VIEWER, type RoomDemo, type RoomPick } from "../data";
import { EASE, SPRINGS } from "../tokens";

/** The ritual every room shares, and how long each beat holds (ms). */
const TIMELINE = [
  { phase: "choose", ms: 1300 },
  { phase: "locked", ms: 700 },
  { phase: "3", ms: 620 },
  { phase: "2", ms: 620 },
  { phase: "1", ms: 620 },
  { phase: "reveal", ms: 1500 },
  { phase: "moment", ms: 2400 },
] as const;

type Phase = (typeof TIMELINE)[number]["phase"];
const LAST = TIMELINE.length - 1;

function PickCard({
  who,
  photo,
  pick,
  phase,
  playing,
}: {
  who: string;
  photo: string | undefined;
  pick: RoomPick;
  phase: Phase;
  /** Off screen the dots hold still, so the page does no work nobody sees. */
  playing: boolean;
}) {
  const revealed = phase === "reveal" || phase === "moment";
  const locked = phase !== "choose";
  return (
    <div>
      <div className="flex items-center gap-2">
        <Face src={photo} px={28} className="h-7 w-7 shrink-0 rounded-full ring-2 ring-white/30" />
        <span className="truncate text-sm font-semibold">{who}</span>
        {/* On a phone the column is too narrow for this; the card says it instead. */}
        <span className="ml-auto hidden shrink-0 text-[0.7rem] text-white/60 sm:inline">
          {revealed ? "Picked" : locked ? "Locked in" : "Choosing…"}
        </span>
      </div>
      <div className="mt-3 [perspective:900px]">
        <motion.div
          className="relative h-32 [transform-style:preserve-3d] sm:h-36"
          initial={false}
          animate={{ rotateY: revealed ? 180 : 0 }}
          transition={{ duration: 0.75, ease: EASE }}
        >
          {/* Face down: choosing, then locked. */}
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-2xl bg-white/[0.08] ring-1 ring-white/15 [backface-visibility:hidden]">
            {locked ? (
              <>
                <Lock className="h-5 w-5 text-white/80" aria-hidden />
                <span className="text-xs font-medium text-white/70">Locked in</span>
              </>
            ) : (
              <>
                <span className="flex gap-1.5" aria-hidden>
                  {[0, 1, 2].map((i) => (
                    <motion.span
                      key={i}
                      className="h-1.5 w-1.5 rounded-full bg-white/70"
                      animate={playing ? { opacity: [0.25, 1, 0.25] } : { opacity: 0.6 }}
                      transition={playing ? { duration: 1, repeat: Infinity, delay: i * 0.16 } : { duration: 0.2 }}
                    />
                  ))}
                </span>
                <span className="text-xs font-medium text-white/70 sm:hidden">Choosing…</span>
              </>
            )}
          </div>
          {/* Face up: the answer. */}
          <div className="absolute inset-0 flex flex-col justify-center rounded-2xl bg-white p-4 text-foreground [backface-visibility:hidden] [transform:rotateY(180deg)]">
            <span className="font-display text-[1.2rem] leading-tight sm:text-[1.35rem]">{pick.title}</span>
            {pick.detail && <span className="mt-1 text-xs text-muted-foreground">{pick.detail}</span>}
          </div>
        </motion.div>
      </div>
    </div>
  );
}

/**
 * One room playing its ritual once. Keyed by the parent, so a new room or a
 * replay starts from "choose" with fresh state.
 */
function RoomStage({
  demo,
  playing,
  onDone,
  onReplay,
}: {
  demo: RoomDemo;
  playing: boolean;
  onDone: () => void;
  onReplay: () => void;
}) {
  const reduce = useReducedMotion();
  // Reduced motion: show where it lands — both answers and the result.
  const [step, setStep] = useState(reduce ? LAST : 0);
  const phase: Phase = TIMELINE[step]?.phase ?? "moment";
  const Icon = ROOM_ICONS[demo.room];

  useEffect(() => {
    if (!playing || reduce) return;
    const beat = TIMELINE[step];
    if (!beat) return;
    const timer = window.setTimeout(() => {
      if (step < LAST) setStep(step + 1);
      else onDone();
    }, beat.ms);
    return () => window.clearTimeout(timer);
  }, [step, playing, reduce, onDone]);

  const counting = phase === "3" || phase === "2" || phase === "1";
  const revealed = phase === "reveal" || phase === "moment";

  return (
    <div
      className={cn(
        "relative min-h-[27rem] overflow-hidden rounded-[2rem] p-6 text-white ring-1 ring-white/10 sm:min-h-[26rem] sm:p-9",
        ROOM_TONES[demo.room].deep,
      )}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/10">
            <Icon className="h-5 w-5" aria-hidden />
          </span>
          <span>
            <span className="block font-semibold">{demo.title}</span>
            <span className="block text-sm text-white/60">{demo.headline}</span>
          </span>
        </div>
        <button
          type="button"
          onClick={onReplay}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white/70 ring-1 ring-white/20 outline-none transition-colors hover:text-white focus-visible:ring-2 focus-visible:ring-white"
          aria-label={`Play ${demo.title} again`}
        >
          <RotateCcw className="h-4 w-4" />
        </button>
      </div>

      <p className="mt-7 max-w-lg font-display text-[1.6rem] leading-tight sm:text-[2.1rem]">{demo.prompt}</p>

      <div className="relative mt-7 grid grid-cols-2 gap-3 sm:gap-6">
        <PickCard who="You" photo={VIEWER.photo} pick={demo.mine} phase={phase} playing={playing} />
        <PickCard who={PARTNER.name} photo={PARTNER.photos[0]} pick={demo.theirs} phase={phase} playing={playing} />

        {/* 3 · 2 · 1 */}
        <AnimatePresence>
          {counting && (
            <motion.span
              key={phase}
              aria-hidden
              className="pointer-events-none absolute left-1/2 top-[55%] -ml-10 -mt-10 flex h-20 w-20 items-center justify-center rounded-full bg-white font-display text-[2.8rem] leading-none text-foreground shadow-2xl"
              initial={{ scale: 0.5, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 1.25, opacity: 0 }}
              transition={{ duration: 0.3, ease: EASE }}
            >
              {phase}
            </motion.span>
          )}
        </AnimatePresence>
      </div>

      <div className="mt-6 flex min-h-[2.75rem] flex-wrap items-center gap-3" aria-live="polite">
        <AnimatePresence>
          {revealed && (
            <motion.p
              key="result"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, ease: EASE, delay: 0.35 }}
              className="flex items-center gap-2 text-[1.05rem] font-semibold"
            >
              <Sparkles className="h-4 w-4 text-gold" aria-hidden />
              {demo.result}
            </motion.p>
          )}
          {phase === "moment" && (
            <motion.span
              key="moment"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={SPRINGS.snappy}
              className="inline-flex items-center gap-1.5 rounded-full bg-white/12 px-3 py-1.5 text-xs font-semibold text-white/90 ring-1 ring-white/15"
            >
              <BookHeart className="h-3.5 w-3.5" aria-hidden />
              Added to Shared Moments
            </motion.span>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

/**
 * Six rooms, one ritual. While the stage is on screen the rooms play in turn;
 * choosing one yourself stops the tour and plays that room.
 */
export function DuoRooms() {
  const stageRef = useRef<HTMLDivElement>(null);
  const tabsRef = useRef<HTMLDivElement>(null);
  const inView = useInView(stageRef, { amount: 0.45 });
  const reduce = useReducedMotion();
  const [active, setActive] = useState(0);
  const [take, setTake] = useState(0);
  const [touring, setTouring] = useState(true);
  const demo = ROOM_DEMOS[active] ?? ROOM_DEMOS[0];

  // On a phone the tabs scroll sideways: keep the room that's playing in view.
  // Only the tab row scrolls, never the page.
  useEffect(() => {
    const list = tabsRef.current;
    const tab = list?.children[active];
    if (!list || !(tab instanceof HTMLElement) || list.scrollWidth <= list.clientWidth) return;
    list.scrollTo({
      left: tab.offsetLeft - (list.clientWidth - tab.offsetWidth) / 2,
      behavior: reduce ? "auto" : "smooth",
    });
  }, [active, reduce]);

  const next = useCallback(() => {
    if (touring) setActive((current) => (current + 1) % ROOM_DEMOS.length);
  }, [touring]);

  const choose = (index: number) => {
    setTouring(false);
    setActive(index);
    setTake((n) => n + 1);
  };

  if (!demo) return null;

  return (
    <div className="mt-12 sm:mt-20 lg:mt-28">
      <div
        ref={tabsRef}
        role="tablist"
        aria-label="Duo rooms"
        className="no-scrollbar relative -mx-4 flex gap-2 overflow-x-auto px-4 pb-2.5 snap-x snap-mandatory scroll-smooth sm:mx-0 sm:flex-wrap sm:px-0"
      >
        {ROOM_DEMOS.map((room, i) => {
          const Icon = ROOM_ICONS[room.room];
          const selected = i === active;
          return (
            <button
              key={room.room}
              type="button"
              role="tab"
              id={`room-tab-${room.room}`}
              aria-selected={selected}
              aria-controls="room-stage"
              onClick={() => choose(i)}
              className={cn(
                "flex shrink-0 snap-start items-center gap-2 rounded-full px-3.5 py-2 text-xs font-semibold outline-none transition-[color,background-color,transform] duration-200 active:scale-95 focus-visible:ring-2 focus-visible:ring-white sm:px-4 sm:py-2.5 sm:text-sm",
                selected ? "bg-white text-foreground" : "bg-white/[0.07] text-white/75 hover:bg-white/15 hover:text-white",
              )}
            >
              <Icon className="h-4 w-4" aria-hidden />
              {room.title}
            </button>
          );
        })}
      </div>

      <div
        ref={stageRef}
        id="room-stage"
        role="tabpanel"
        aria-labelledby={`room-tab-${demo.room}`}
        className="mt-5"
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={`${demo.room}-${take}`}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.4, ease: EASE }}
          >
            <RoomStage
              demo={demo}
              playing={inView}
              onDone={next}
              onReplay={() => setTake((n) => n + 1)}
            />
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
