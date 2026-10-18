import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import { useEffect } from "react";
import { useReducedMotion } from "framer-motion";

gsap.registerPlugin(ScrollTrigger);

/**
 * Smooth scrolling for the landing page, and the one loop everything runs on.
 *
 * Lenis and ScrollTrigger each want to drive their own frame loop, and when
 * they do, ScrollTrigger samples a scroll position Lenis has already moved on
 * from — pinned sections then lag behind the page by a frame. So Lenis's own
 * rAF is turned off and GSAP's ticker drives it instead, with ScrollTrigger
 * updated on every Lenis scroll. One clock, one position.
 *
 * Two details that are easy to get wrong: the ticker reports seconds while
 * `raf` expects milliseconds, and GSAP's lag smoothing will skip frames after
 * a stall, which shows up as the pinned phone jumping.
 *
 * Returns nothing: it is a side effect for as long as the landing page is
 * mounted. The app itself never scrolls this way — only `/` does, and leaving
 * it destroys the instance so the app's own scrolling is untouched.
 */
export function useSmoothScroll(): void {
  const reduce = useReducedMotion();

  useEffect(() => {
    // Someone who asked for less motion gets the browser's own scrolling, which
    // lands where they expect immediately. ScrollTrigger still works; it simply
    // reads native scroll.
    if (reduce) return;

    const lenis = new Lenis({
      // Long enough to feel carried, short enough that a flick still arrives.
      duration: 1.05,
      easing: (t: number) => Math.min(1, 1.001 - 2 ** (-10 * t)),
      // Touch devices already have momentum scrolling; smoothing it again
      // fights the platform and feels slippery.
      smoothWheel: true,
      autoRaf: false,
    });

    const onScroll = () => ScrollTrigger.update();
    lenis.on("scroll", onScroll);

    const tick = (time: number) => lenis.raf(time * 1000); // ticker gives seconds
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);

    return () => {
      lenis.off("scroll", onScroll);
      gsap.ticker.remove(tick);
      gsap.ticker.lagSmoothing(500, 33); // back to GSAP's default for the app
      lenis.destroy();
    };
  }, [reduce]);
}
