import { useGSAP } from "@gsap/react";
import { useReducedMotion } from "framer-motion";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { PhoneFrame } from "../components/PhoneFrame";
import { CampusScreen } from "../screens/CampusScreen";
import { DiscoverScreen } from "../screens/DiscoverScreen";
import { DuoScreen } from "../screens/DuoScreen";
import { MatchScreen } from "../screens/MatchScreen";
import { ANCHOR, CONTAINER, SURFACE, TYPE } from "../tokens";

gsap.registerPlugin(ScrollTrigger, useGSAP);

/**
 * The product loop, as five beats. Each one is a claim the screen beside it
 * proves, which is why the copy is specific rather than aspirational.
 */
const BEATS = [
  {
    id: "see",
    title: "Everyone here is from your campus.",
    body: "No distance filter, no strangers from three cities over. One college, verified by its own email domain — so the person on screen is someone you could actually run into tomorrow.",
    screen: <DiscoverScreen liked={false} />,
    label: "Discover",
    points: ["Verified by college email", "One campus, not a radius", "A live check that you're a real person"],
  },
  {
    id: "context",
    title: "You already have something to say.",
    body: "The card tells you what you share before you decide: the same reading week, the same walk between lectures, two interests in common. Not a percentage — the actual reason.",
    screen: <DiscoverScreen liked />,
    label: "Discover",
    points: ["Shared interests, named", "The same year or programme", "How you each like to spend a free evening"],
  },
  {
    id: "match",
    title: "A match only happens both ways.",
    body: "No one sees that you liked them unless they liked you back. When it lands, it opens somewhere to go — not an empty thread waiting for whoever blinks first.",
    screen: <MatchScreen />,
    label: "Matches",
    points: ["A pass is private and permanent", "Seven swaps a week, free", "Unmatch or block from anywhere"],
  },
  {
    id: "duo",
    title: "Then you do something together.",
    body: "A Duo is a room for exactly two people. Pick a song for each other, watch the same scene, answer the same question at the same time. What you do there is what you remember.",
    screen: <DuoScreen />,
    label: "Your Duo",
    points: ["Six rooms to choose from", "Both answer before either sees", "Whatever you make is kept for the two of you"],
  },
  {
    id: "campus",
    title: "And the rest of campus, just for today.",
    body: "Campus is everyone's photos from the last day: the fest, the canteen queue, the view from the library roof. Double-tap to like one, or ask whoever posted it to a quick game of This or That. Posts disappear after 24 hours, and the game isn't saved at all.",
    screen: <CampusScreen />,
    label: "Campus",
    points: ["Posts disappear after 24 hours", "Only the poster sees how many liked it", "Games are live and never saved"],
  },
] as const;

/**
 * The page's one orchestrated moment: a single phone that stays with you while
 * the writing beside it changes.
 *
 * It is one sequence rather than five separate sections because the product is
 * one loop — see, know why, match, do something, and the campus around it —
 * and cutting it into separate scroll-and-fade blocks is what made the old page read as a feature list. The
 * phone is pinned for the length of the section and crossfades between the
 * real app screens, so what is being claimed and what is being shown are never
 * more than a sentence apart.
 *
 * Without a pointer, or with reduced motion, it degrades to the same five
 * beats stacked — each with its own phone, no pinning, no scrubbing.
 */
export function ProductScroll() {
  const reduce = useReducedMotion();
  const root = useRef<HTMLElement>(null);
  const [active, setActive] = useState(0);

  useGSAP(
    () => {
      if (reduce) return;
      // Below `lg` the beats are stacked, so there is nothing to pin.
      const mm = gsap.matchMedia();
      mm.add("(min-width: 1024px)", () => {
        const copy = gsap.utils.toArray<HTMLElement>("[data-beat]");

        // Each beat owns a stretch of the section; entering it swaps the screen.
        copy.forEach((el, i) => {
          ScrollTrigger.create({
            trigger: el,
            start: "top 60%",
            end: "bottom 60%",
            onToggle: ({ isActive }) => isActive && setActive(i),
          });
        });
      });
      return () => mm.revert();
    },
    { scope: root, dependencies: [reduce] },
  );

  const s = SURFACE.night;

  return (
    <section
      ref={root}
      id="product"
      aria-labelledby="product-title"
      className={cn(s.bg, ANCHOR, "relative")}
    >
      {/* One lamp, low and warm, so the dark has a source rather than being flat. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[60rem] bg-[radial-gradient(60%_50%_at_70%_0%,hsl(350_70%_50%/0.18),transparent_70%)]"
      />

      <h2 id="product-title" className="sr-only">
        How Campus Crush works
      </h2>

      <div className={cn(CONTAINER, "relative grid gap-12 py-20 lg:grid-cols-[1fr_minmax(0,26rem)] lg:gap-24 lg:py-32")}>
        {/* The writing. Each beat is a full viewport on wide screens, which is
            what gives the pinned phone something to be pinned through. */}
        <div>
          {BEATS.map((beat, i) => (
            <div
              key={beat.id}
              data-beat
              className="flex min-h-0 flex-col justify-center py-12 lg:min-h-[86vh] lg:py-0"
            >
              <p className={cn(TYPE.meta, s.muted, "mb-5 font-medium")}>
                {i + 1} of {BEATS.length}
              </p>
              <h3 className={cn(TYPE.h2, s.fg, "max-w-[18ch]")}>{beat.title}</h3>
              <p className={cn(TYPE.lead, s.muted, "mt-6 max-w-[38ch]")}>{beat.body}</p>

              <ul className={cn(TYPE.body, s.muted, "mt-8 grid gap-2.5 border-t pt-7", s.line)}>
                {beat.points.map((point) => (
                  <li key={point} className="flex items-start gap-3">
                    <span
                      aria-hidden
                      className={cn("mt-[0.6em] h-px w-5 shrink-0 bg-current opacity-40")}
                    />
                    {point}
                  </li>
                ))}
              </ul>

              {/* Stacked layout: every beat carries its own screen. */}
              <div className="mt-9 w-[min(68vw,17rem)] lg:hidden">
                <PhoneFrame label={beat.label}>{beat.screen}</PhoneFrame>
              </div>
            </div>
          ))}
        </div>

        {/* The phone, pinned. Hidden below `lg`, where the beats carry their own. */}
        <div className="hidden lg:block">
          {/* safe-area-exempt: hidden below `lg`, so it never meets a notch. */}
          <div className="sticky top-0 flex h-screen items-center justify-center">
            <div className="relative w-[min(23rem,38vh)]">
              {BEATS.map((beat, i) => (
                <div
                  key={beat.id}
                  aria-hidden={i !== active}
                  className={cn(
                    "transition-opacity duration-500",
                    i === 0 ? "relative" : "absolute inset-0",
                    i === active ? "opacity-100" : "pointer-events-none opacity-0",
                  )}
                >
                  <PhoneFrame label={beat.label}>{beat.screen}</PhoneFrame>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
