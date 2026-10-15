import { motion, useReducedMotion, type MotionProps } from "framer-motion";
import { ArrowRight, Heart, Mail, Sparkles } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { Logo } from "@/components/brand/Logo";
import { Photo } from "@/components/ui/Photo";
import { CAMPUS_LABEL } from "@/config/campus";
import { PROFILES } from "@/data/profiles";

const EASE = [0.2, 0.8, 0.2, 1] as const;

type Entrance = Pick<MotionProps, "initial" | "animate" | "transition">;

/** Three sample students (the landing page's illustrations), fanned like a hand of cards. */
const FAN = [
  { id: "cc-aarushi", rotate: -9, x: "-58%", y: 10 },
  { id: "cc-kabir", rotate: 0, x: "0%", y: -6 },
  { id: "cc-tara", rotate: 9, x: "58%", y: 10 },
] as const;

/**
 * A decorative fan of sample photos (hidden from screen readers; nobody real is
 * shown before signing in). The cards size themselves to the space the screen
 * has (container query units), so a short phone gets a smaller fan instead of a
 * squeezed layout, and a very short one none.
 */
function CampusFan({ reduce }: { reduce: boolean }) {
  const cards = FAN.flatMap((card) => {
    const profile = PROFILES.find((sample) => sample.id === card.id);
    return profile ? [{ ...card, profile }] : [];
  });
  return (
    <div className="hide-when-short relative flex h-full items-center justify-center" aria-hidden>
      {cards.map(({ id, profile, rotate, x, y }, i) => (
        <motion.div
          key={id}
          className="absolute aspect-[3/4] h-[min(12.5rem,80cqh)] overflow-hidden rounded-[1.4rem] bg-muted card-shadow ring-4 ring-background"
          style={{ zIndex: i === 1 ? 2 : 1 }}
          initial={reduce ? { opacity: 0, rotate, x, y } : { opacity: 0, rotate: 0, x: "0%", y: 30 }}
          animate={{ opacity: 1, rotate, x, y }}
          transition={{ duration: reduce ? 0.3 : 0.9, delay: reduce ? 0 : 0.2 + i * 0.08, ease: EASE }}
        >
          <Photo src={profile.photos[0]} alt="" frameClassName="h-full w-full" />
        </motion.div>
      ))}
      <motion.span
        // Centred on the middle card's bottom edge: half its height below the
        // middle, less the 6px it's lifted, less half the badge.
        className="absolute bottom-[calc(50%_-_min(6.25rem,40cqh)_-_1rem)] z-10 flex h-11 w-11 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-[0_10px_24px_-8px_hsl(var(--primary)/0.7)] ring-4 ring-background"
        initial={{ opacity: 0, scale: reduce ? 1 : 0.4 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.5, delay: reduce ? 0 : 0.75, ease: EASE }}
      >
        <Heart className="h-5 w-5 fill-current" />
      </motion.span>
    </div>
  );
}

export default function Welcome() {
  const navigate = useNavigate();
  const reduce = useReducedMotion();

  // Entrance helpers — full fade-up sequence normally, simple fades if the
  // user prefers reduced motion.
  const enter = (delay: number): Entrance =>
    reduce
      ? {
          initial: { opacity: 0 },
          animate: { opacity: 1 },
          transition: { duration: 0.3 },
        }
      : {
          initial: { opacity: 0, y: 14 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.55, delay, ease: EASE },
        };

  return (
    <div className="relative min-h-app overflow-hidden bg-background">
      {/* Editorial background: warm cream, soft light. Radial glows rather than
          big blurs, which cost a phone a repaint every frame they move. */}
      <div className="pointer-events-none absolute inset-0" aria-hidden>
        <div className="glow absolute -right-32 -top-32 h-96 w-96 text-primary/25" />
        <div className="glow absolute -left-28 top-1/4 h-80 w-80 text-plum/15" />
        <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-accent/40 to-transparent" />
      </div>

      {/* A grid, not a flex column: its middle row gets a definite height,
          which the photo fan sizes itself from. */}
      <div className="relative mx-auto grid min-h-app w-full max-w-md grid-rows-[auto_minmax(0,1fr)_auto] px-6 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(1.75rem,env(safe-area-inset-bottom))]">
        {/* Branding */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: reduce ? 0 : 0.1, duration: 0.5, ease: EASE }}
        >
          <Logo />
        </motion.div>

        {/* The space between the logo and the words: students from the campus. */}
        <div className="min-h-0 py-6 [container-type:size]">
          <CampusFan reduce={Boolean(reduce)} />
        </div>

        <div>
          {/* Positioning pill */}
          <motion.span
            {...enter(0.25)}
            className="inline-flex items-center gap-2 rounded-full bg-card px-3 py-1.5 text-xs font-medium text-plum ring-1 ring-border"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-primary" /> Built for{" "}
            {CAMPUS_LABEL}
          </motion.span>

          {/* Headline */}
          <h1 className="mt-5 font-display text-[2.55rem] leading-[1.06] tracking-tight text-balance">
            <motion.span {...enter(0.4)} className="block">
              Meet someone
            </motion.span>
            <motion.span
              initial={
                reduce ? { opacity: 0 } : { opacity: 0, y: 14, filter: "blur(8px)" }
              }
              animate={
                reduce ? { opacity: 1 } : { opacity: 1, y: 0, filter: "blur(0px)" }
              }
              transition={{ duration: 0.7, delay: reduce ? 0 : 0.5, ease: EASE }}
              className="block italic text-primary"
            >
              worth knowing.
            </motion.span>
          </h1>

          {/* Supporting copy */}
          <motion.div {...enter(0.65)}>
            <p className="mt-5 max-w-sm text-[1.02rem] font-medium leading-snug text-foreground/80">
              A more thoughtful way to meet people from your campus.
            </p>
            <p className="mt-1.5 text-[0.9rem] leading-relaxed text-muted-foreground">
              Real students. Shared context. Better conversations.
            </p>
          </motion.div>

          {/* Trust line */}
          <motion.p
            {...enter(0.8)}
            className="mt-3.5 flex items-center gap-1.5 text-xs text-muted-foreground"
          >
            <Mail className="h-3.5 w-3.5 shrink-0 text-primary-ink" aria-hidden />
            College email required to join.
          </motion.p>

          {/* CTAs */}
          <motion.div {...enter(0.95)} className="mt-9 flex flex-col gap-3">
            <motion.button
              type="button"
              whileTap={reduce ? {} : { scale: 0.985 }}
              onClick={() => navigate(ROUTES.signup)}
              className="group flex w-full items-center justify-center gap-2 rounded-full bg-foreground py-4 text-sm font-semibold text-background transition-[filter] duration-200 hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              Join Campus Crush
              <ArrowRight
                className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5"
                aria-hidden
              />
            </motion.button>
            <button
              type="button"
              onClick={() => navigate(ROUTES.login)}
              className="w-full rounded-full border border-border bg-card/60 py-4 text-sm font-medium text-muted-foreground transition-colors hover:bg-card hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background tap"
            >
              Already have an account?{" "}
              <span className="font-semibold text-foreground">Log in</span>
            </button>
            <button
              type="button"
              onClick={() => navigate(ROUTES.login)}
              className="flex w-full items-center justify-center gap-2 rounded-full border border-primary/30 bg-primary/10 py-3 text-xs font-semibold text-primary transition-colors hover:bg-primary/20 tap"
            >
              <Sparkles className="h-3.5 w-3.5" />
              1-Click Demo Testing Mode
            </button>
          </motion.div>

          {/* Legal */}
          <motion.p
            {...enter(1.1)}
            className="mt-5 text-center text-[0.7rem] leading-relaxed text-muted-foreground"
          >
            By continuing, you agree to our{" "}
            <Link to={ROUTES.guidelines} className="underline underline-offset-2 hover:text-foreground">
              Community guidelines
            </Link>{" "}
            and{" "}
            <Link to={ROUTES.privacy} className="underline underline-offset-2 hover:text-foreground">
              Privacy notice
            </Link>
            .
          </motion.p>
        </div>
      </div>
    </div>
  );
}
