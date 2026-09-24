import { motion, useInView } from "framer-motion";
import { Check, Sparkles } from "lucide-react";
import { useRef, useState } from "react";
import { ProfileCardFace } from "@/components/discovery/ProfileCardFace";
import { cn } from "@/lib/utils";
import { Reveal } from "../components/Reveal";
import { SectionHeader } from "../components/SectionHeader";
import { PARTNER_GALLERY, SHARED, SHARED_LINES } from "../data";
import { ANCHOR, CONTAINER, EASE, IN_VIEW, SECTION_Y } from "../tokens";

const POINTS = [
  "Program, year and campus up front.",
  "What they're here for, in their own words.",
  "Why you're seeing them — in plain language, never a score.",
] as const;

/**
 * Where each shared-context note lands around the card (wide screens): all in
 * the photo's upper half, so none covers the card's own words.
 */
const NOTE_SPOTS = ["-left-40 top-[4%]", "-right-44 top-[17%]", "-left-36 top-[30%]"] as const;

export function DiscoverStory() {
  const [photoIndex, setPhotoIndex] = useState(0);
  const [whyOpen, setWhyOpen] = useState(false);
  const photos = PARTNER_GALLERY.photos.length;
  // The card loads her whole gallery up front (so flipping never flashes), so
  // it only arrives once the visitor is about a screen away.
  const cardRef = useRef<HTMLDivElement>(null);
  const near = useInView(cardRef, { once: true, margin: "900px 0px" });

  return (
    <section
      id="discover"
      aria-labelledby="discover-title"
      className={cn(SECTION_Y, ANCHOR, "relative overflow-hidden bg-card/70")}
    >
      <div className={cn(CONTAINER, "grid items-center gap-12 sm:gap-16 lg:grid-cols-2 lg:gap-20")}>
        <div>
          <SectionHeader
            eyebrow="Discover"
            title="Discover people, *not profiles.*"
            titleId="discover-title"
            lead="One person at a time: what they study, what they're into, how they spend their evenings — and what you already share, in plain words."
          />
          <ul className="mt-8 space-y-3.5">
            {POINTS.map((point, i) => (
              <li key={point}>
                <Reveal delay={0.1 + i * 0.08} y={12} className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/12 text-primary-ink">
                    <Check className="h-3.5 w-3.5" aria-hidden />
                  </span>
                  <span className="text-foreground/85">{point}</span>
                </Reveal>
              </li>
            ))}
          </ul>
          <Reveal delay={0.35} y={10}>
            <p className="mt-8 text-sm text-muted-foreground">
              It's the real card — tap the photo to flip through, or the line at the bottom to see why
              she's in your deck.
            </p>
          </Reveal>
        </div>

        <div className="relative mx-auto w-full max-w-[22rem]">
          <motion.div
            ref={cardRef}
            initial={{ opacity: 0, y: 40, rotate: -2 }}
            whileInView={{ opacity: 1, y: 0, rotate: 0 }}
            viewport={IN_VIEW}
            transition={{ duration: 1, ease: EASE }}
            className="relative aspect-[3/4.4]"
          >
            {near && (
              <ProfileCardFace
                profile={PARTNER_GALLERY}
                signals={SHARED.signals}
                variant="photo"
                photoIndex={photoIndex}
                whyOpen={whyOpen}
                interactive
                onToggleWhy={() => setWhyOpen((open) => !open)}
              />
            )}
            {/* Tap zones over the photo, like the app: left goes back, right goes on. */}
            {near && !whyOpen && photos > 1 && (
              <div className="absolute inset-x-0 top-0 flex h-[55%]">
                <button
                  type="button"
                  aria-label="Previous photo"
                  className="h-full flex-1 outline-none focus-visible:bg-white/10"
                  onClick={() => setPhotoIndex((i) => (i - 1 + photos) % photos)}
                />
                <button
                  type="button"
                  aria-label="Next photo"
                  className="h-full flex-1 outline-none focus-visible:bg-white/10"
                  onClick={() => setPhotoIndex((i) => (i + 1) % photos)}
                />
              </div>
            )}
          </motion.div>

          {/* The shared context, surfacing around the card. */}
          <ul className="mt-6 space-y-2 lg:mt-0" aria-label="What you share">
            {SHARED_LINES.map((line, i) => (
              <motion.li
                key={line}
                initial={{ opacity: 0, y: 12, scale: 0.96 }}
                whileInView={{ opacity: 1, y: 0, scale: 1 }}
                viewport={IN_VIEW}
                transition={{ duration: 0.6, ease: EASE, delay: 0.7 + i * 0.22 }}
                className={cn(
                  "flex items-start gap-2 rounded-2xl bg-background px-3.5 py-2.5 text-[0.84rem] font-medium leading-snug card-shadow ring-1 ring-border lg:absolute lg:w-[12.5rem] lg:bg-card",
                  NOTE_SPOTS[i],
                )}
              >
                <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold" aria-hidden />
                {line}
              </motion.li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
