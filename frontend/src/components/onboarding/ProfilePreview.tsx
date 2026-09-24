import { AnimatePresence, motion, type PanInfo } from "framer-motion";
import { useState } from "react";
import { Badge, type BadgeTone } from "@/components/ui/Bits";
import { PREVIEW_PLACEHOLDER_PHOTO } from "@/data/demoPhotos";
import { useImageFallback } from "@/hooks/useImageFallback";
import { placeLine } from "@/lib/place";
import { cn } from "@/lib/utils";
import type { ProfilePreviewModel } from "@/types";

/** Horizontal drag distance (px) that changes photo. */
const PHOTO_SWIPE_PX = 40;

interface TagRowProps {
  label: string;
  items: readonly string[];
  tone?: BadgeTone;
}

function TagRow({ label, items, tone = "default" }: TagRowProps) {
  if (items.length === 0) return null;
  return (
    <div className="mt-3">
      <p className="text-[0.62rem] font-semibold uppercase tracking-wider text-muted-foreground">
        {label}
      </p>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {items.map((item) => (
          <Badge key={item} tone={tone}>
            {item}
          </Badge>
        ))}
      </div>
    </div>
  );
}

// A real product profile — not a form summary. Swipeable photos, clear hierarchy
// from name down to prompts.
export function ProfilePreview({ profile }: { profile: ProfilePreviewModel }) {
  const [index, setIndex] = useState(0);
  const photos =
    profile.photos.length > 0 ? profile.photos : [PREVIEW_PLACEHOLDER_PHOTO];
  const current = useImageFallback(photos[index]);
  const go = (delta: number) =>
    setIndex((i) => (i + delta + photos.length) % photos.length);

  const handleDragEnd = (
    _event: MouseEvent | TouchEvent | PointerEvent,
    info: PanInfo,
  ) => {
    if (info.offset.x < -PHOTO_SWIPE_PX) go(1);
    else if (info.offset.x > PHOTO_SWIPE_PX) go(-1);
  };

  return (
    <div className="mt-5 overflow-hidden rounded-[1.5rem] card-shadow ring-1 ring-border">
      <div className="relative aspect-[4/5] overflow-hidden bg-black">
        <AnimatePresence mode="wait" initial={false}>
          <motion.img
            key={index}
            src={current.src}
            onError={current.onError}
            alt={`${profile.name} — photo ${index + 1}`}
            initial={{ opacity: 0, x: 28 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -28 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            className="absolute inset-0 h-full w-full object-cover"
            draggable={false}
          />
        </AnimatePresence>
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-transparent" />

        <div className="absolute bottom-4 left-4 right-4 text-white">
          <div className="font-display text-2xl leading-tight">
            {profile.name}
            {profile.age !== null ? ` · ${profile.age}` : ""}
          </div>
          {profile.username && (
            <div className="text-[0.8rem] text-white/60">@{profile.username}</div>
          )}
          <div className="mt-0.5 text-sm text-white/85">
            {[profile.program, profile.year].filter(Boolean).join(" · ")}
          </div>
          <div className="text-xs text-white/70">
            {placeLine(profile.college, profile.city, profile.campusLocation)}
          </div>
        </div>

        {photos.length > 1 && (
          <>
            <div className="absolute bottom-2 left-1/2 flex -translate-x-1/2 gap-1.5">
              {photos.map((_, i) => (
                <span
                  key={i}
                  className={cn(
                    "h-1.5 rounded-full transition-all duration-200",
                    i === index ? "w-4 bg-white" : "w-1.5 bg-white/40",
                  )}
                />
              ))}
            </div>
            <motion.div
              className="absolute inset-0 cursor-grab"
              drag="x"
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={0.18}
              onDragEnd={handleDragEnd}
            />
          </>
        )}
      </div>

      <div className="bg-card p-4">
        <p className="text-[0.95rem] leading-relaxed text-foreground/90">
          {profile.bio || "No bio yet."}
        </p>
        <TagRow
          label="At college"
          items={[
            profile.semester,
            profile.graduationYear ? `Class of ${profile.graduationYear}` : "",
          ].filter(Boolean)}
          tone="gold"
        />
        <TagRow label="Into" items={profile.interests} tone="primary" />
        <TagRow label="Vibe" items={profile.vibes} tone="plum" />
        <TagRow label="Campus rhythm" items={profile.campusRhythm} tone="gold" />
        {profile.lookingForIsCustom ? (
          <div className="mt-3">
            <p className="text-[0.62rem] font-semibold uppercase tracking-wider text-muted-foreground">
              Looking for
            </p>
            <p className="mt-1 text-sm leading-relaxed text-foreground/85">“{profile.lookingFor}”</p>
          </div>
        ) : (
          <TagRow label="Looking for" items={profile.lookingFor ? [profile.lookingFor] : []} />
        )}
        <TagRow label="Great first hangout" items={profile.firstHangout} />
        {profile.prompts.length > 0 && (
          <div className="mt-4 space-y-2.5">
            {profile.prompts.map((prompt) => (
              <div key={prompt.q} className="rounded-2xl bg-muted/60 p-3.5">
                <p className="font-display text-[0.95rem]">{prompt.q}</p>
                <p className="mt-1 text-sm leading-relaxed text-foreground/75">
                  {prompt.a}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
