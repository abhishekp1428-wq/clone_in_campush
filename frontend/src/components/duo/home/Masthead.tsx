import { ArrowRight } from "lucide-react";
import { Fragment, useState } from "react";
import { CAMPUS_RHYTHMS, HANGOUTS, INTENTS, ONBOARDING_INTERESTS, ONBOARDING_VIBES } from "@/config/onboarding";
import { Photo } from "@/components/ui/Photo";
import { contentWidth, useMeasured, useNarrowerThanText } from "@/hooks/useNarrowerThanText";
import { andYouSince, herePresence } from "@/lib/duo";
import { sharedChips, type SharedSignal } from "@/lib/sharedContext";
import { cn } from "@/lib/utils";
import type { DuoParticipant, DuoPresence } from "@/types";
import {
  MAST_PAD_X,
  MAST_ROW_TOP,
  MAST_TOP,
  mastNameSize,
  PASSPORTS,
  type PassportPhoto,
} from "../duoHeaderGeometry";

/**
 * The name and the line under it. The Match Moment measures a copy of these
 * (same classes) to land its photos on the passport photos, so they're shared.
 */
export const MAST_NAME = "text-balance font-display leading-[0.95]";

/** Leaves a little of the line spare, for Shrikhand's slant past its last letter. */
const FIT_SPARE = 0.97;

/**
 * The name, wrapping between its words and never inside one. Its size is
 * fitted to the longest word by mastNameSize; but Android's text size grows
 * the font after that fit (200% doubles it), so here the words are measured as
 * drawn, after layout and before paint, and the name shrinks by what the
 * widest one overflows, down to the 1.25rem floor. Past that a word is cut
 * short with an ellipsis; the whole name is still what's read out. The Match
 * Moment measures its own copy, so it lands on the same lines.
 */
export function MastName({ name, as: Tag = "h1" }: { name: string; as?: "h1" | "p" }) {
  const [fit, setFit] = useState(1);
  // Measured as it mounts, as it resizes and as the text size changes, so it
  // also grows back when the text gets smaller (useMeasured).
  const ref = useMeasured<HTMLElement>((node) => {
    const width = contentWidth(node);
    const words = node.querySelectorAll<HTMLElement>("[data-word]");
    const widest = Math.max(0, ...Array.from(words, (word) => word.getBoundingClientRect().width));
    if (width <= 0 || widest <= 0) return;
    // The words were measured at the fit they're drawn at, which a pending
    // update may not have reached yet: scale that one, never the pending one.
    const drawn = Number(node.dataset.fit) || 1;
    const next = Math.min(1, (drawn * width * FIT_SPARE) / widest);
    setFit((now) => (Math.abs(next - now) < 0.01 ? now : next));
  });
  return (
    <Tag
      ref={ref}
      data-fit={fit}
      className={cn(MAST_NAME, "[overflow-wrap:normal] overflow-x-clip text-ellipsis")}
      style={{ fontSize: mastNameSize(name, fit) }}
    >
      {name
        .trim()
        .split(/\s+/)
        .map((word, i) => (
          <Fragment key={i}>
            {i > 0 && " "}
            <span data-word>{word}</span>
          </Fragment>
        ))}
    </Tag>
  );
}

export const MAST_SUB = "mt-[7px] font-title text-[0.9375rem] leading-[1.35] text-muted-foreground";

/** The app's own words for what people pick; anything else was written by them and stays as written. */
const OWN_WORDS = new Set<string>([
  ...ONBOARDING_INTERESTS,
  ...ONBOARDING_VIBES,
  ...CAMPUS_RHYTHMS,
  ...HANGOUTS,
  ...INTENTS.map((intent) => intent.label),
]);

const midSentence = (value: string) => (OWN_WORDS.has(value) ? value.toLowerCase() : value);

/** The Match Moment fades out over 200ms; the staple lands just after. */
const STAPLE_DELAY_MS = 220;

interface MastheadProps {
  partner: DuoParticipant;
  me: DuoParticipant;
  signals: readonly SharedSignal[];
  presence: DuoPresence;
  /** When they matched, and the app's clock. */
  matchedAt: number;
  now: number;
  /** The staple lands (first visit, straight from the Match Moment); otherwise it's simply there. */
  staple: boolean;
  onViewProfile: () => void;
}

/**
 * Who this Duo is with: their name, the two of you as passport photos stapled
 * together, whether they're here, and what you both picked.
 */
export function Masthead({ partner, me, signals, presence, matchedAt, now, staple, onViewProfile }: MastheadProps) {
  const here = herePresence(presence, partner.name);
  const chips = sharedChips(signals, 3).map(midSentence);
  // Side by side leaves the lines about 200px: stacked once that's too narrow for
  // the text as drawn (Android's larger text sizes, a small phone).
  const row = useNarrowerThanText<HTMLDivElement>(18);
  return (
    <section className="@container" style={{ paddingTop: MAST_TOP, paddingInline: MAST_PAD_X }}>
      <MastName name={partner.name} />
      <p className={MAST_SUB}>{andYouSince(matchedAt, now)}</p>

      <div
        ref={row.ref}
        data-narrow={row.narrow || undefined}
        className={cn(
          "grid grid-cols-[136px_minmax(0,1fr)] items-start gap-4 @max-[300px]:grid-cols-1 @max-[300px]:gap-3",
          row.narrow && "grid-cols-1 gap-3",
        )}
        style={{ marginTop: MAST_ROW_TOP }}
      >
        <button
          type="button"
          onClick={onViewProfile}
          aria-label={`View ${partner.name}'s profile`}
          className="relative block h-[136px] w-[136px] rounded-md"
        >
          <Passport photo={PASSPORTS[0]} src={partner.photo} front />
          <Passport photo={PASSPORTS[1]} src={me.photo} />
          <span className="absolute left-[60px] top-[10px] z-[3] block h-3 w-[34px] -rotate-6" aria-hidden>
            <Staple landing={staple} />
          </span>
        </button>

        {/* A name longer than the whole line still breaks rather than running off it. */}
        <div className="min-w-0 pt-0.5 [overflow-wrap:anywhere]">
          <p
            className={cn(
              "flex items-start gap-2 text-[0.9375rem] leading-[1.35]",
              here.live ? "font-semibold text-foreground" : "font-medium text-muted-foreground",
            )}
            aria-live="polite"
          >
            <span
              className={cn("mt-[0.42em] h-2 w-2 shrink-0 rounded-full", here.live ? "bg-success" : "bg-muted-foreground")}
              aria-hidden
            />
            {here.line}
          </p>
          <p className="mt-2 text-[0.9375rem] leading-[1.42] text-muted-foreground">
            {chips.length > 0 ? (
              <>
                You both picked <SharedList values={chips} />.
              </>
            ) : (
              `You and ${partner.name} are just getting to know each other.`
            )}
          </p>
          <button
            type="button"
            onClick={onViewProfile}
            className="inline-flex min-h-11 items-center text-left text-[0.906rem] font-bold text-primary-ink"
          >
            {/* One run of text, so the arrow follows the last word when a long name wraps. */}
            <span>
              {partner.name}'s profile
              <ArrowRight className="ml-[3px] inline h-3.5 w-3.5 align-[-0.15em]" strokeWidth={2.2} aria-hidden />
            </span>
          </button>
        </div>
      </div>
    </section>
  );
}

/** "a, b and c", each in marigold: what the two of you share. */
function SharedList({ values }: { values: readonly string[] }) {
  return values.map((value, i) => (
    <Fragment key={value}>
      {i > 0 && (i === values.length - 1 ? " and " : ", ")}
      <b className="font-semibold text-gold-ink">{value}</b>
    </Fragment>
  ));
}

/** A passport photo: a print on a paper border, a little crooked. */
function Passport({ photo, src, front = false }: { photo: PassportPhoto; src: string | undefined; front?: boolean }) {
  return (
    <span
      className={cn("absolute block bg-paper p-1 card-shadow", front && "z-[2]")}
      style={{ left: photo.left, top: photo.top, width: photo.width, height: photo.height, rotate: `${photo.rotate}deg` }}
    >
      <Photo src={src} alt="" frameClassName="h-full w-full" />
    </span>
  );
}

/**
 * One staple through both photos. It lands with the stamp's curve (2.2× → 1,
 * past flat and back) when it's new; the wrapper's −6° plus the stamp's −3°
 * is its resting tilt either way.
 */
function Staple({ landing }: { landing: boolean }) {
  return (
    <svg
      viewBox="0 0 34 12"
      className={cn("block h-full w-full", landing ? "animate-stamp" : "-rotate-3")}
      // Inline, because .animate-stamp's shorthand outranks a delay utility. It waits
      // for the Match Moment to finish fading, so it lands on photos already in place.
      style={landing ? { animationDelay: `${STAPLE_DELAY_MS}ms` } : undefined}
    >
      <path d="M4 7.6H30" stroke="hsl(var(--ink))" strokeOpacity={0.45} strokeWidth={4.4} strokeLinecap="round" />
      <path d="M4 5.6H30" stroke="hsl(var(--muted-foreground))" strokeWidth={3} strokeLinecap="round" />
      <path d="M6 4.9H27" stroke="hsl(var(--foreground))" strokeOpacity={0.7} strokeWidth={0.9} strokeLinecap="round" />
    </svg>
  );
}
