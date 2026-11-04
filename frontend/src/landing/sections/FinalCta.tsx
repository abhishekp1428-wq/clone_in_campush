import { useInView } from "framer-motion";
import { useRef } from "react";
import { ROUTES } from "@/app/routes";
import { cn } from "@/lib/utils";
import { CtaLink } from "../components/CtaLink";
import { GetTheApp } from "../components/GetTheApp";
import { Headline } from "../components/Headline";
import { Magnetic } from "../components/Magnetic";
import { Reveal } from "../components/Reveal";
import { CONTAINER, GRAIN, TYPE } from "../tokens";

/** The ending: deep plum, slow light, one invitation. */
export function FinalCta() {
  const sectionRef = useRef<HTMLElement>(null);
  // The light only drifts while someone can see it.
  const visible = useInView(sectionRef);

  return (
    <section
      ref={sectionRef}
      id="join"
      aria-labelledby="join-title"
      className="relative isolate overflow-hidden gradient-duo py-28 text-center text-white sm:py-36 lg:py-44"
    >
      {/* Slow-moving light: radial gradients drifting on transform only. */}
      <div
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-0 -z-10",
          !visible && "[&>*]:[animation-play-state:paused]",
        )}
      >
        <div className="glow animate-aurora-a absolute -left-[10%] -top-1/3 h-[46rem] w-[46rem] text-primary/40" />
        <div className="glow animate-aurora-b absolute -right-[15%] top-1/4 h-[40rem] w-[40rem] text-gold/25" />
        <div className="glow animate-aurora-c absolute -bottom-1/2 left-1/4 h-[40rem] w-[40rem] text-[hsl(300_40%_45%/0.35)]" />
        <div className="absolute inset-0 opacity-30 mix-blend-soft-light" style={{ backgroundImage: GRAIN }} />
      </div>

      <div className={CONTAINER}>
        <Headline
          id="join-title"
          text="Someone worth knowing might be closer than you think."
          className={`${TYPE.h2} mx-auto max-w-4xl`}
          accentClassName="italic text-[hsl(350_85%_80%)]"
        />
        <Reveal delay={0.25}>
          <p className="mx-auto mt-6 max-w-xl text-lg leading-relaxed text-white/75">
            Your campus already has the people. We just make meeting them a little easier.
          </p>
        </Reveal>
        <Reveal delay={0.4} className="mt-8 sm:mt-10 flex flex-col items-center justify-center gap-3 w-full sm:w-auto sm:flex-row">
          <Magnetic className="w-full sm:w-auto">
            <CtaLink to={ROUTES.signup} tone="light" size="lg" className="w-full sm:w-auto">
              Join Campus Crush
            </CtaLink>
          </Magnetic>
          <CtaLink to={ROUTES.login} tone="ghostLight" size="lg" arrow={false} className="w-full sm:w-auto">
            Log in
          </CtaLink>
        </Reveal>
        <Reveal delay={0.55} className="mt-8">
          <GetTheApp onDark center fallback="Opens right in your phone's browser." />
        </Reveal>
      </div>
    </section>
  );
}
