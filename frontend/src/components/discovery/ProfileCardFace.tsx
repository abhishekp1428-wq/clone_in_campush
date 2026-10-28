import { AnimatePresence, motion } from "framer-motion";
import { ChevronUp, Sparkles, X } from "lucide-react";
import type { ReactNode } from "react";
import { Verified } from "@/components/ui/Bits";
import { Photo } from "@/components/ui/Photo";
import type { CardVariant } from "@/lib/discovery";
import { intentDisplay } from "@/lib/intent";
import { placeLine } from "@/lib/place";
import {
  NO_SHARED_REASON,
  whySummary,
  type SharedSignal,
} from "@/lib/sharedContext";
import { cn } from "@/lib/utils";
import type { DiscoveryProfile } from "@/types";

/** Interests shown on a card (after what they're here for) before "+N". */
const CARD_INTERESTS = 2;

type Tone = "onPhoto" | "onCard";

interface CardFaceProps {
  profile: DiscoveryProfile;
  signals: readonly SharedSignal[];
  variant: CardVariant;
  photoIndex: number;
  whyOpen: boolean;
  /** Only the top card shows interactive affordances. */
  interactive: boolean;
  onToggleWhy: () => void;
}

/**
 * What a Discover card shows. Every variant keeps the same identity block
 * (name, age, college) and a shared-context line that opens
 * "Why you're seeing them"; they differ in what leads.
 */
export function ProfileCardFace(props: CardFaceProps) {
  const { variant } = props;
  return (
    <div className="relative h-full w-full overflow-hidden rounded-[1.75rem] bg-card card-shadow ring-1 ring-black/5">
      {variant === "prompt" ? (
        <PromptLed {...props} />
      ) : variant === "gallery" ? (
        <GalleryLed {...props} />
      ) : variant === "shared" ? (
        <SharedLed {...props} />
      ) : (
        <PhotoLed {...props} />
      )}
      <WhyPanel {...props} />
    </div>
  );
}

function PhotoStack({
  profile,
  photoIndex,
}: Pick<CardFaceProps, "profile" | "photoIndex">) {
  return (
    <div className="absolute inset-0 bg-foreground">
      {profile.photos.map((src, i) => (
        <Photo
          key={src}
          src={src}
          alt={i === photoIndex ? `${profile.name}, photo ${i + 1} of ${profile.photos.length}` : ""}
          aria-hidden={i !== photoIndex}
          // Load every photo up front so tapping to the next one never flashes.
          loading="eager"
          frameClassName={cn(
            "absolute inset-0 transition-opacity duration-300",
            i === photoIndex ? "opacity-100" : "opacity-0",
          )}
        />
      ))}
    </div>
  );
}

function ProgressBars({
  count,
  index,
  className,
}: {
  count: number;
  index: number;
  className?: string;
}) {
  if (count < 2) return null;
  return (
    <div className={cn("pointer-events-none absolute inset-x-3 top-3 z-10 flex gap-1.5", className)} aria-hidden>
      {Array.from({ length: count }, (_, i) => (
        <span key={i} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/30">
          <span
            className={cn(
              "block h-full w-full origin-left rounded-full bg-white transition-transform duration-300",
              i === index ? "scale-x-100" : "scale-x-0",
            )}
          />
        </span>
      ))}
    </div>
  );
}

function Identity({ profile, tone }: { profile: DiscoveryProfile; tone: Tone }) {
  const onPhoto = tone === "onPhoto";
  return (
    <div className="min-w-0">
      <h2 className="flex items-baseline gap-1.5 leading-tight">
        <span className="truncate font-display text-[1.6rem]">{profile.name},</span>
        <span className={cn("text-[1.3rem]", onPhoto ? "text-white/90" : "text-foreground/80")}>
          {profile.age}
        </span>
        {profile.verified && (
          <Verified size={17} className={cn("self-center", onPhoto && "text-white")} />
        )}
      </h2>
      <p className={cn("truncate text-[0.78rem]", onPhoto ? "text-white/60" : "text-muted-foreground")}>
        @{profile.username}
      </p>
      {/* Branch and year are deliberately not on the card: on one campus they
          narrow someone down to a handful of people before they've chosen to
          share that. They stay on the full profile. */}
      <p
        className={cn(
          "mt-1 truncate text-xs",
          onPhoto ? "text-white/65" : "text-muted-foreground",
        )}
      >
        {placeLine(profile.college, profile.city, profile.campusLocation)}
      </p>
    </div>
  );
}

/** What they're here for, then a few interests. Short cards drop the whole row. */
function Interests({ profile, tone }: { profile: DiscoveryProfile; tone: Tone }) {
  const shown = profile.interests.slice(0, CARD_INTERESTS);
  const more = profile.interests.length - shown.length;
  const chip =
    tone === "onPhoto" ? "bg-white/20 text-white" : "bg-muted text-foreground/75";
  return (
    <div className="card-extra mt-2.5 flex flex-wrap gap-1.5">
      <span
        className={cn(
          "rounded-full px-2.5 py-1 text-[0.72rem] font-semibold ring-1 ring-inset",
          tone === "onPhoto" ? "text-white ring-white/50" : "text-plum ring-plum/25",
        )}
      >
        <span className="sr-only">Here for: </span>
        {intentDisplay(profile.intention, profile.customIntention)}
      </span>
      {shown.map((interest) => (
        <span key={interest} className={cn("rounded-full px-2.5 py-1 text-[0.72rem] font-medium", chip)}>
          {interest}
        </span>
      ))}
      {more > 0 && (
        <span
          className={cn(
            "rounded-full px-2 py-1 text-[0.72rem] font-medium",
            tone === "onPhoto" ? "text-white/75" : "text-muted-foreground",
          )}
        >
          +{more} more
        </span>
      )}
    </div>
  );
}

/** The one-line shared context; opens "Why you're seeing them". */
function SharedLine({
  signals,
  tone,
  interactive,
  whyOpen,
  onToggleWhy,
  className,
}: Pick<CardFaceProps, "signals" | "interactive" | "whyOpen" | "onToggleWhy"> & {
  tone: Tone;
  className?: string;
}) {
  const [top] = signals;
  const text = top ? top.sentence.replace(/\.$/, "") : NO_SHARED_REASON;
  return (
    <button
      type="button"
      data-card-control
      tabIndex={interactive ? 0 : -1}
      onClick={onToggleWhy}
      aria-expanded={whyOpen}
      aria-label={`Why you're seeing them: ${text}`}
      className={cn(
        "flex min-h-10 w-full items-center gap-2 rounded-xl px-3 py-2 text-left transition-colors",
        tone === "onPhoto"
          ? "bg-white/[0.17] text-white hover:bg-white/25"
          : "bg-accent text-plum hover:bg-accent/80",
        className,
      )}
    >
      <Sparkles className={cn("h-4 w-4 shrink-0", tone === "onPhoto" ? "text-amber-200" : "text-gold")} aria-hidden />
      <span className="min-w-0 flex-1 truncate text-[0.8rem] font-medium">{text}</span>
      <ChevronUp className="h-4 w-4 shrink-0 opacity-70" aria-hidden />
    </button>
  );
}

const PHOTO_GRADIENT =
  "pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 via-45% to-transparent to-70%";

function PhotoLed(props: CardFaceProps) {
  const { profile, photoIndex } = props;
  return (
    <>
      <PhotoStack profile={profile} photoIndex={photoIndex} />
      <div className={PHOTO_GRADIENT} />
      <ProgressBars count={profile.photos.length} index={photoIndex} />
      <div className="absolute inset-x-0 bottom-0 p-4 pb-4 text-white">
        <div className="px-1">
          <Identity profile={profile} tone="onPhoto" />
          <p className="card-extra mt-2 line-clamp-2 font-display text-[1.02rem] leading-snug text-white/95">
            {profile.bio}
          </p>
          <Interests profile={profile} tone="onPhoto" />
        </div>
        <SharedLine {...props} tone="onPhoto" className="mt-3" />
      </div>
    </>
  );
}

function PromptLed(props: CardFaceProps) {
  const { profile, photoIndex } = props;
  const [prompt] = profile.prompts;
  return (
    <>
      <div className="card-prompt-photo absolute inset-x-0 top-0 h-[57%] overflow-hidden">
        <PhotoStack profile={profile} photoIndex={photoIndex} />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
        <ProgressBars count={profile.photos.length} index={photoIndex} />
        <div className="absolute inset-x-5 bottom-3.5 text-white">
          <Identity profile={profile} tone="onPhoto" />
        </div>
      </div>
      <div className="card-prompt-panel absolute inset-x-0 bottom-0 flex h-[43%] flex-col bg-card px-5 pb-4 pt-3.5">
        {prompt && (
          <>
            <p className="truncate text-[0.68rem] font-semibold uppercase tracking-wider text-muted-foreground">
              {prompt.q}
            </p>
            <p className="card-prompt-answer mt-1 line-clamp-3 font-display text-[1.1rem] leading-snug text-foreground">
              {prompt.a}
            </p>
          </>
        )}
        {/* Taller cards have room under the prompt; short ones drop this row. */}
        <Interests profile={profile} tone="onCard" />
        <SharedLine {...props} tone="onCard" className="mt-auto" />
      </div>
    </>
  );
}

function SharedLed(props: CardFaceProps) {
  const { profile, photoIndex, signals, interactive, whyOpen, onToggleWhy } = props;
  return (
    <>
      <PhotoStack profile={profile} photoIndex={photoIndex} />
      <div className={PHOTO_GRADIENT} />
      <ProgressBars count={profile.photos.length} index={photoIndex} />
      <div className="absolute inset-x-0 bottom-0 p-4 text-white">
        <div className="px-1">
          <Identity profile={profile} tone="onPhoto" />
        </div>
        <button
          type="button"
          data-card-control
          tabIndex={interactive ? 0 : -1}
          onClick={onToggleWhy}
          aria-expanded={whyOpen}
          className="mt-3 block w-full rounded-2xl bg-white/[0.17] p-3.5 text-left transition-colors hover:bg-white/25"
        >
          <span className="sr-only">Why you're seeing them. </span>
          <span className="card-extra flex items-center justify-between text-[0.66rem] font-semibold uppercase tracking-wider text-white/75">
            You have a few things in common
            <ChevronUp className="h-3.5 w-3.5" aria-hidden />
          </span>
          <span className="mt-1.5 block space-y-1.5">
            {signals.slice(0, 3).map((signal, i) => (
              <span
                key={signal.kind}
                className={cn("flex items-start gap-2 text-[0.84rem] leading-snug", i === 2 && "card-extra")}
              >
                <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-200" aria-hidden />
                {signal.sentence}
              </span>
            ))}
          </span>
        </button>
      </div>
    </>
  );
}

function GalleryLed(props: CardFaceProps) {
  const { profile } = props;
  const [main, second, third] = profile.photos;
  const tile = (src: string | undefined, label: string, className: string) => (
    <Photo src={src} alt={label} frameClassName={cn("h-full w-full", className)} />
  );
  return (
    <>
      <div className="card-gallery-grid absolute inset-x-0 top-0 grid h-[60%] grid-cols-3 grid-rows-2 gap-[3px] bg-card">
        {tile(main, `${profile.name}, main photo`, "col-span-2 row-span-2")}
        {tile(second, `${profile.name}, photo 2`, "")}
        {tile(third, `${profile.name}, photo 3`, "")}
      </div>
      <div className="card-gallery-panel absolute inset-x-0 bottom-0 flex h-[40%] flex-col bg-card px-5 pb-4 pt-3.5">
        <Identity profile={profile} tone="onCard" />
        <p className="card-extra mt-1.5 line-clamp-1 font-display text-[0.98rem] text-foreground/85">
          {profile.bio}
        </p>
        <SharedLine {...props} tone="onCard" className="mt-auto" />
      </div>
    </>
  );
}

/** "Why you're seeing them": transparent, human reasons, never a score. */
function WhyPanel({ signals, whyOpen, onToggleWhy, interactive }: CardFaceProps) {
  const reasons = signals.slice(0, 3);
  return (
    <AnimatePresence>
      {whyOpen && interactive && (
        <motion.div
          data-card-control
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 12 }}
          transition={{ duration: 0.22 }}
          className="absolute inset-x-3 bottom-3 z-20 rounded-2xl bg-background/97 p-4 text-foreground shadow-xl ring-1 ring-border"
          role="region"
          aria-label="Why you're seeing them"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[0.68rem] font-semibold uppercase tracking-wider text-muted-foreground">
                Why you're seeing them
              </p>
              <p className="mt-1 text-sm font-semibold">{whySummary(signals)}</p>
            </div>
            <button
              type="button"
              onClick={onToggleWhy}
              aria-label="Close"
              className="-mr-1 -mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full hover:bg-muted"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {reasons.length > 0 ? (
            <ul className="mt-2.5 space-y-1.5">
              {reasons.map((signal) => (
                <Reason key={signal.kind}>{signal.sentence}</Reason>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">
              Discover shows people from across campus, not only people like you.
            </p>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Reason({ children }: { children: ReactNode }) {
  return (
    <li className="flex items-start gap-2 text-sm text-foreground/80">
      <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-primary" aria-hidden />
      {children}
    </li>
  );
}
