import {
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
  type PanInfo,
} from "framer-motion";
import {
  forwardRef,
  memo,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import type { CardVariant } from "@/lib/discovery";
import type { DiscoveryCard } from "@/services";
import { SPRING } from "@/lib/motion";
import { cn } from "@/lib/utils";
import type { DiscoveryProfile } from "@/types";
import { ProfileCardFace } from "./ProfileCardFace";

export type SwipeDirection = "left" | "right";

export interface SwipeCardHandle {
  /** Animates the card out as if swiped (used by the action buttons and keys). */
  swipe(direction: SwipeDirection): void;
}

interface SwipeCardProps {
  entry: DiscoveryCard;
  variant: CardVariant;
  /** 0 for the current card, 1 for the one waiting behind it. */
  stackIndex: number;
  /** "Why you're seeing them" reasons, read out with the card. */
  why: readonly string[];
  /** Slide in from the left (a pass that was just undone). */
  enterFromLeft: boolean;
  /** Called before a like commits; return false to cancel (e.g. out of likes). */
  beforeLike: () => boolean;
  /** The card has finished leaving the screen. */
  onSwipe: (profile: DiscoveryProfile, direction: SwipeDirection) => void;
  onView: (profile: DiscoveryProfile) => void;
}

/** Drag distance (px) that commits a swipe. */
const SWIPE_DISTANCE = 110;
/** A fast flick commits sooner... */
const SWIPE_VELOCITY = 550;
/** ...once it has moved at least this far. */
const MIN_FLICK = 40;
/** How far a committed card travels. */
const EXIT_X = 560;
/** Where a restored card starts, off to the left. */
const RESTORE_FROM_X = -EXIT_X * 0.75;
/** Taps in the top part of a card change photo; lower down they open the profile. */
const PHOTO_TAP_AREA = 0.6;

const STACK = {
  scaleStep: 0.05,
  offsetY: 14,
  behindOpacity: 0.75,
} as const;

/**
 * A Discover card in the stack. The top card follows the finger 1:1 (no drag
 * constraints, so nothing fights the release animation), flies out with the
 * gesture's speed, or springs back. Memoised: it only re-renders when its own
 * data changes, never because Discover re-rendered mid-animation.
 */
const SwipeCardImpl = forwardRef<SwipeCardHandle, SwipeCardProps>(function SwipeCard(
  { entry, variant, stackIndex, why, enterFromLeft, beforeLike, onSwipe, onView },
  ref,
) {
  const { profile, signals } = entry;
  const isTop = stackIndex === 0;
  const reduce = useReducedMotion();
  // A restored card starts off-screen on its very first frame (no flash at centre).
  const x = useMotionValue(enterFromLeft ? RESTORE_FROM_X : 0);
  const y = useMotionValue(0);
  // Paper pivots around the fingers holding it: grab the bottom half and the top
  // swings the other way.
  const grip = useRef(1);
  const rotate = useTransform(x, (value) => Math.max(-14, Math.min(14, (value / 240) * 11 * grip.current)));
  const likeOpacity = useTransform(x, [30, 110], [0, 1]);
  const passOpacity = useTransform(x, [-110, -30], [1, 0]);
  const viewOpacity = useTransform(y, [-110, -30], [1, 0]);
  const [photo, setPhoto] = useState(0);
  const [whyOpen, setWhyOpen] = useState(false);
  const leaving = useRef(false);
  const dragged = useRef(false);

  // A restored card slides back in from where it left.
  useEffect(() => {
    if (!enterFromLeft) return;
    const controls = animate(x, 0, reduce ? { duration: 0.15 } : SPRING.soft);
    return () => controls.stop();
  }, [enterFromLeft, reduce, x]);

  // Escape closes "Why you're seeing them".
  useEffect(() => {
    if (!whyOpen) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") setWhyOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [whyOpen]);

  const flyOut = (direction: SwipeDirection, velocityX = 0, offsetY = 0) => {
    if (leaving.current) return;
    leaving.current = true;
    setWhyOpen(false);
    // Faster flicks leave faster, so the motion carries the gesture's momentum.
    const duration = reduce
      ? 0.15
      : Math.max(0.2, Math.min(0.34, 0.34 - Math.abs(velocityX) / 8000));
    animate(y, offsetY * 0.4, { duration, ease: "easeOut" });
    animate(x, direction === "right" ? EXIT_X : -EXIT_X, {
      duration,
      ease: [0.25, 0.6, 0.4, 1],
      onComplete: () => onSwipe(profile, direction),
    });
  };

  useImperativeHandle(ref, () => ({
    swipe: (direction) => {
      if (leaving.current) return;
      if (direction === "right" && !beforeLike()) return;
      flyOut(direction);
    },
  }));

  const snapBack = () => {
    animate(x, 0, SPRING.snap);
    animate(y, 0, SPRING.snap);
  };

  // Gestures use framer's pan events and drive x/y directly instead of `drag`:
  // `drag` attaches layout projection, which re-measures the page (forced
  // reflows) every time a card re-renders, e.g. as the next card is promoted.
  const panFrom = useRef({ x: 0, y: 0 });
  const wasArmed = useRef(false);
  const canPan = isTop && !whyOpen;

  const handlePanStart = (event: globalThis.PointerEvent | MouseEvent | TouchEvent, info: PanInfo) => {
    if (!canPan || leaving.current) return;
    dragged.current = true;
    const card = (event.target as Element | null)?.closest("[data-swipe-card]")?.getBoundingClientRect();
    grip.current = card && info.point.y - window.scrollY > card.top + card.height / 2 ? -1 : 1;
    x.stop();
    y.stop();
    panFrom.current = { x: x.get(), y: y.get() };
  };

  const handlePan = (_event: unknown, info: PanInfo) => {
    if (!canPan || leaving.current || !dragged.current) return;
    const nextX = panFrom.current.x + info.offset.x;
    // One light tick the moment a release would count, on phones that can.
    const armed = Math.abs(nextX) > SWIPE_DISTANCE;
    if (armed !== wasArmed.current) {
      wasArmed.current = armed;
      if (armed) navigator.vibrate?.(8);
    }
    x.set(nextX);
    y.set(panFrom.current.y + info.offset.y);
  };

  const handlePanEnd = (_event: unknown, info: PanInfo) => {
    if (!canPan || leaving.current || !dragged.current) return;
    const offset = { x: x.get(), y: y.get() };
    const { velocity } = info;
    const horizontal = Math.abs(offset.x) >= Math.abs(offset.y) * 0.6;
    const right =
      horizontal &&
      (offset.x > SWIPE_DISTANCE || (velocity.x > SWIPE_VELOCITY && offset.x > MIN_FLICK));
    const left =
      horizontal &&
      (offset.x < -SWIPE_DISTANCE || (velocity.x < -SWIPE_VELOCITY && offset.x < -MIN_FLICK));
    const up =
      offset.y < -SWIPE_DISTANCE || (velocity.y < -SWIPE_VELOCITY && offset.y < -MIN_FLICK);

    if (right) {
      if (beforeLike()) flyOut("right", velocity.x, offset.y);
      else snapBack();
    } else if (left) {
      flyOut("left", velocity.x, offset.y);
    } else if (up) {
      snapBack();
      onView(profile);
    } else {
      snapBack();
    }
    // The click that ends a drag shouldn't count as a tap.
    window.setTimeout(() => {
      dragged.current = false;
    }, 80);
  };

  const handleTap = (event: MouseEvent<HTMLDivElement>) => {
    if (!isTop || dragged.current || leaving.current) return;
    if (event.target instanceof Element && event.target.closest("[data-card-control]")) return;
    if (whyOpen) {
      setWhyOpen(false);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const relX = (event.clientX - rect.left) / rect.width;
    const relY = (event.clientY - rect.top) / rect.height;
    const count = profile.photos.length;
    if (variant !== "gallery" && count > 1 && relY < PHOTO_TAP_AREA) {
      if (relX < 0.3) {
        setPhoto((p) => Math.max(0, p - 1));
        return;
      }
      if (relX > 0.7) {
        setPhoto((p) => Math.min(count - 1, p + 1));
        return;
      }
    }
    onView(profile);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onView(profile);
    }
  };

  return (
    <motion.div
      className="absolute inset-0"
      style={{ zIndex: 10 - stackIndex, willChange: "transform" }}
      initial={enterFromLeft ? false : { scale: 0.9, y: 28, opacity: 0 }}
      animate={{
        scale: 1 - stackIndex * STACK.scaleStep,
        y: stackIndex * STACK.offsetY,
        opacity: isTop ? 1 : STACK.behindOpacity,
      }}
      transition={reduce ? { duration: 0.15 } : SPRING.card}
      aria-hidden={!isTop}
    >
      <motion.div
        data-swipe-card
        onPanStart={handlePanStart}
        onPan={handlePan}
        onPanEnd={handlePanEnd}
        // The card owns every touch gesture while on top (no page scroll, no back-swipe).
        style={{ x, y, rotate, willChange: "transform", touchAction: canPan ? "none" : "auto" }}
        onClick={handleTap}
        onKeyDown={handleKeyDown}
        tabIndex={isTop ? 0 : -1}
        role="group"
        aria-roledescription="profile card"
        aria-label={`${profile.name}, ${profile.age}. Why you're seeing them: ${why.join(", ")}. Press Enter to view profile.`}
        className={cn(
          "relative h-full w-full select-none rounded-[1.75rem] outline-hidden focus-visible:ring-4 focus-visible:ring-primary/35",
          isTop ? "cursor-grab active:cursor-grabbing" : "pointer-events-none",
        )}
      >
        <ProfileCardFace
          profile={profile}
          signals={signals}
          variant={variant}
          photoIndex={photo}
          whyOpen={whyOpen}
          interactive={isTop}
          onToggleWhy={() => setWhyOpen((open) => !open)}
        />
        {isTop && (
          <>
            <motion.span
              style={{ opacity: likeOpacity }}
              className="pointer-events-none absolute left-5 top-8 z-20 -rotate-6 rounded-[0.4rem] bg-paper px-3 pb-0.5 pt-1.5 font-shout text-[1.6rem] leading-none text-primary-ink shadow-lg"
              aria-hidden
            >
              LIKE
            </motion.span>
            <motion.span
              style={{ opacity: passOpacity }}
              className="pointer-events-none absolute right-5 top-8 z-20 rotate-6 rounded-[0.4rem] bg-paper px-3 pb-0.5 pt-1.5 font-shout text-[1.6rem] leading-none text-foreground/70 shadow-lg"
              aria-hidden
            >
              PASS
            </motion.span>
            <motion.span
              style={{ opacity: viewOpacity }}
              className="pointer-events-none absolute inset-x-0 top-8 z-20 mx-auto w-fit rounded-[0.4rem] bg-paper px-3 pb-0.5 pt-1.5 font-shout text-[1.6rem] leading-none text-plum shadow-lg"
              aria-hidden
            >
              VIEW
            </motion.span>
          </>
        )}
      </motion.div>
    </motion.div>
  );
});

export const SwipeCard = memo(SwipeCardImpl);
