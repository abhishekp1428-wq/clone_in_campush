import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ChevronDown, Heart, MapPin, MoreHorizontal, Sparkles, UserX, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { SafetySheet } from "@/components/safety/SafetySheet";
import { Badge, CampusVerified, Verified, type BadgeTone } from "@/components/ui/Bits";
import { intentCopy } from "@/config/onboarding";
import { useDeferredMount } from "@/hooks/useDeferredMount";
import { useNarrowerThanText } from "@/hooks/useNarrowerThanText";
import { useScrollLock } from "@/hooks/useScrollLock";
import { intentDisplay } from "@/lib/intent";
import { SPRING } from "@/lib/motion";
import { sharedChips, whySummary, type SharedSignal } from "@/lib/sharedContext";
import { cn } from "@/lib/utils";
import { discoveryService } from "@/services";
import type { DiscoveryProfile } from "@/types";
import { PhotoGallery } from "./PhotoGallery";

interface ProfileDetailProps {
  open: boolean;
  /** The profile to show; null while open means it couldn't be found. */
  profile: DiscoveryProfile | null;
  signals: readonly SharedSignal[];
  /** Show Pass / Like (Discover); otherwise the view is read-only (Duo, past matches). */
  actions: boolean;
  outOfLikes?: boolean;
  onClose: () => void;
  onPass?: () => void;
  onLike?: () => void;
  onReported?: () => void;
  onBlocked?: () => void;
}

/** The full profile: much richer than the card, with the same shared context. */
export function ProfileDetail({
  open,
  profile,
  signals,
  actions,
  outOfLikes = false,
  onClose,
  onPass,
  onLike,
  onReported,
  onBlocked,
}: ProfileDetailProps) {
  const reduce = useReducedMotion();
  const closeRef = useRef<HTMLButtonElement>(null);
  const [safetyOpen, setSafetyOpen] = useState(false);
  // Once the photos scroll away, the floating controls become a solid top bar.
  const [condensed, setCondensed] = useState(false);
  useScrollLock(open);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  // The lower sections start below the fold and render a frame after the sheet
  // starts sliding up, so opening never costs more than one light frame.
  const showDetails = useDeferredMount(open);

  useEffect(() => {
    if (!open) return;
    setCondensed(false);
    closeRef.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="profile-detail"
          initial={reduce ? { opacity: 0 } : { y: "100%" }}
          animate={reduce ? { opacity: 1 } : { y: 0 }}
          exit={reduce ? { opacity: 0 } : { y: "100%" }}
          transition={reduce ? { duration: 0.15 } : SPRING.sheet}
          role="dialog"
          aria-modal="true"
          aria-label={profile ? `${profile.name}'s profile` : "Profile"}
          className="fixed inset-0 z-50 bg-background"
          style={{ willChange: "transform" }}
        >
          {profile ? (
            <>
              <div
                className="no-scrollbar h-full overflow-y-auto overscroll-contain"
                onScroll={(event) => {
                  const el = event.currentTarget;
                  setCondensed(el.scrollTop > el.clientHeight * 0.5);
                }}
              >
                <PhotoGallery
                  photos={profile.photos}
                  name={profile.name}
                  className="aspect-4/5 max-h-[62%] w-full"
                />
                <Content
                  profile={profile}
                  signals={signals}
                  bottomPadding={actions}
                  details={showDetails}
                  onSafety={onReported || onBlocked ? () => setSafetyOpen(true) : undefined}
                />
              </div>

              <div
                className={cn(
                  "absolute inset-x-0 top-0 z-10 flex items-center gap-2 px-3 pb-2 pt-[max(1.5rem,calc(env(safe-area-inset-top)+0.9rem))] transition-colors duration-200",
                  condensed && "border-b border-border bg-background/97 pt-[max(0.6rem,env(safe-area-inset-top))]",
                )}
              >
                <button
                  ref={closeRef}
                  type="button"
                  onClick={onClose}
                  aria-label="Close profile"
                  className={cn(
                    "flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors",
                    condensed
                      ? "text-foreground hover:bg-card"
                      : "bg-black/35 text-white hover:bg-black/50",
                  )}
                >
                  <ChevronDown className="h-5 w-5" />
                </button>
                <p
                  className={cn(
                    "min-w-0 flex-1 truncate font-title text-lg transition-opacity",
                    condensed ? "opacity-100" : "opacity-0",
                  )}
                  aria-hidden={!condensed}
                >
                  {profile.name}, {profile.age}
                </p>
                {(onReported || onBlocked) && (
                  <button
                    type="button"
                    onClick={() => setSafetyOpen(true)}
                    aria-label={`Report or block ${profile.name}`}
                    className={cn(
                      "flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors",
                      condensed
                        ? "text-foreground hover:bg-card"
                        : "bg-black/35 text-white hover:bg-black/50",
                    )}
                  >
                    <MoreHorizontal className="h-5 w-5" />
                  </button>
                )}
              </div>

              {actions && (
                <div className="absolute inset-x-0 bottom-0 z-10 bg-linear-to-t from-background via-background/95 to-background/0 px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-8">
                  <div className="mx-auto flex max-w-md gap-3">
                    <button
                      type="button"
                      onClick={onPass}
                      className="flex min-h-14 flex-1 items-center justify-center gap-2 rounded-full bg-card text-sm font-semibold text-foreground/80 ring-1 ring-border transition hover:bg-muted tap"
                    >
                      <X className="h-5 w-5" aria-hidden /> Pass
                    </button>
                    <button
                      type="button"
                      onClick={onLike}
                      className={cn(
                        "flex min-h-14 flex-[1.4] items-center justify-center gap-2 rounded-full text-sm font-semibold transition tap",
                        outOfLikes
                          ? "bg-card text-primary-ink ring-1 ring-primary/30"
                          : "bg-primary-strong text-primary-foreground shadow-[0_10px_24px_-10px_hsl(var(--primary)/0.7)]",
                      )}
                    >
                      <Heart className="h-5 w-5" fill={outOfLikes ? "none" : "currentColor"} aria-hidden />
                      Like
                    </button>
                  </div>
                </div>
              )}

              <SafetySheet
                open={safetyOpen}
                name={profile.name}
                onClose={() => setSafetyOpen(false)}
                onReport={(reason, detail) => discoveryService.report(profile.id, reason, detail)}
                onReported={() => onReported?.()}
                onBlocked={() => onBlocked?.()}
              />
            </>
          ) : (
            <div className="flex h-full flex-col items-center justify-center px-8 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
                <UserX className="h-6 w-6" aria-hidden />
              </span>
              <p className="mt-4 font-display text-xl">Couldn't load this profile.</p>
              <p className="mt-1.5 text-sm text-muted-foreground">
                They may have left, or this link is out of date.
              </p>
              <button
                ref={closeRef}
                type="button"
                onClick={onClose}
                className="mt-6 min-h-12 rounded-full bg-primary px-6 text-sm font-semibold text-ink tap"
              >
                Back
              </button>
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-7">
      <h3 className="text-[0.77rem] font-semibold uppercase tracking-wider text-muted-foreground">
        {title}
      </h3>
      <div className="mt-2.5">{children}</div>
    </section>
  );
}

function Tags({ items, tone }: { items: readonly string[]; tone: BadgeTone }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((item) => (
        <Badge key={item} tone={tone} className="px-3 py-1.5 text-[0.85rem]">
          {item}
        </Badge>
      ))}
    </div>
  );
}

function Content({
  profile,
  signals,
  bottomPadding,
  details,
  onSafety,
}: {
  profile: DiscoveryProfile;
  signals: readonly SharedSignal[];
  bottomPadding: boolean;
  /** Render the sections below the fold (deferred by a frame on open). */
  details: boolean;
  onSafety?: () => void;
}) {
  const chips = sharedChips(signals, 4);
  const nameRow = useNarrowerThanText<HTMLDivElement>(16);
  return (
    <div className={cn("mx-auto max-w-md px-5 pt-5", bottomPadding ? "pb-36" : "pb-12")}>
      {/*
        A name is up to 40 letters, maybe one word. It breaks to fit rather than
        push the age and badge off screen; and once large text leaves the row
        under 16rem, the age and badge may drop to the next line, so the name
        has the whole row and ordinary words stay whole. Measured against the
        text as drawn, which Android's text size grows (useNarrowerThanText).
      */}
      <div ref={nameRow.ref} data-narrow={nameRow.narrow || undefined} className="group/name">
        <h2 className="flex items-baseline gap-2 group-data-[narrow]/name:flex-wrap">
          <span className="min-w-0 font-display text-[2rem] leading-tight [overflow-wrap:anywhere]">{profile.name},</span>
          <span className="text-2xl text-foreground/80">{profile.age}</span>
          {profile.verified && <Verified size={20} className="self-center" />}
        </h2>
      </div>
      <p className="text-sm text-muted-foreground">@{profile.username}</p>
      {/* Branch and year are not shown to other students anywhere: on one
          campus they narrow someone to a handful of people before they have
          chosen to share it. The student still sees their own on Profile. */}
      <p className="mt-1 text-sm text-muted-foreground">{profile.college}</p>
      <p className="mt-0.5 flex items-center gap-1 text-sm text-muted-foreground">
        <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden />
        <span className="sr-only">Based in </span>
        {[profile.city, profile.campusLocation].filter(Boolean).join(" · ")}
      </p>
      {profile.verified && <CampusVerified className="mt-2.5" />}

      <div className="mt-5 rounded-2xl bg-accent p-4">
        <p className="flex items-center gap-1.5 text-[0.77rem] font-semibold uppercase tracking-wider text-plum">
          <Sparkles className="h-3.5 w-3.5" aria-hidden />
          {chips.length > 0 ? "You have a few things in common" : "Why you're seeing them"}
        </p>
        {chips.length > 0 && (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {chips.map((chip) => (
              <span
                key={chip}
                className="rounded-full bg-background px-3 py-1.5 text-[0.85rem] font-medium text-foreground/85 ring-1 ring-plum/10"
              >
                {chip}
              </span>
            ))}
          </div>
        )}
        <p className="mt-2.5 text-sm text-foreground/75">
          {chips.length > 0 ? (
            <>
              <span className="font-semibold text-foreground/85">Why you're seeing them: </span>
              {whySummary(signals)}
            </>
          ) : (
            whySummary(signals)
          )}
        </p>
      </div>

      <p className="mt-7 text-[1.25rem] font-medium leading-snug text-foreground">{profile.bio}</p>

      {details && (
        <>
          {profile.prompts.map((prompt) => (
            <div key={prompt.q} className="mt-4 rounded-2xl bg-card p-4 ring-1 ring-border">
              <p className="text-[0.79rem] font-semibold uppercase tracking-wider text-muted-foreground">
                {prompt.q}
              </p>
              <p className="mt-1.5 text-[1.15rem] font-medium leading-snug">{prompt.a}</p>
            </div>
          ))}

          <Section title="Looking for">
            <p className="text-[0.95rem] font-medium">
              {intentDisplay(profile.intention, profile.customIntention)}
            </p>
            {profile.intention !== "custom" && (
              <p className="mt-0.5 text-sm text-muted-foreground">
                {intentCopy(profile.intention).sub}
              </p>
            )}
          </Section>
          <Section title="Ideal first hangout">
            <Tags items={profile.firstHangout} tone="gold" />
          </Section>
          <Section title="Interests">
            <Tags items={profile.interests} tone="primary" />
          </Section>
          <Section title="Vibe">
            <Tags items={profile.vibes} tone="plum" />
          </Section>
          <Section title="Campus rhythm">
            <Tags items={profile.campusRhythm} tone="default" />
          </Section>

          {onSafety && (
            <div className="mt-9 border-t border-border pt-4">
              <button
                type="button"
                onClick={onSafety}
                className="min-h-10 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                Report or block {profile.name}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
