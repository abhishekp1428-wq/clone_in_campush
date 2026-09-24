import { motion } from "framer-motion";
import { ArrowRight, ChevronRight, Sparkles } from "lucide-react";
import { useRef, type ReactNode } from "react";
import { ACTIVITIES } from "@/config/activities";
import { ROOMS } from "@/config/rooms";
import type { ResumeItem } from "@/lib/duo";
import type { DuoExperience } from "@/lib/duoRecommendations";
import { cn } from "@/lib/utils";
import type { ActivityKind, DuoRoomId } from "@/types";
import { ACTIVITY_ICONS, ROOM_ICONS, ROOM_TONES } from "../icons";

/** Opens a room (with the card-to-room transition from `from`) or an activity in it. */
export type OpenExperience = (room: DuoRoomId, activity: ActivityKind | null, from: HTMLElement | null) => void;

export function DuoSection({
  title,
  subtitle,
  action,
  children,
  className,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("mt-8 px-4", className)}>
      <div className="mb-3 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-[1.3rem] leading-tight">{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

/** "Continue your Duo": something actually in progress, to pick back up. */
export function ResumeCard({ item, onOpen }: { item: ResumeItem; onOpen: OpenExperience }) {
  const ref = useRef<HTMLButtonElement>(null);
  const Icon = item.activity ? ACTIVITY_ICONS[item.activity] : ROOM_ICONS[item.room];
  return (
    <motion.button
      ref={ref}
      type="button"
      onClick={() => onOpen(item.room, item.activity, ref.current)}
      whileTap={{ scale: 0.98 }}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className={cn(
        "mx-4 mt-4 flex w-[calc(100%-2rem)] items-center gap-3 rounded-[1.4rem] p-3.5 text-left ring-1 transition-colors",
        item.urgent ? "bg-primary/10 ring-primary/25" : "bg-card/90 ring-border hover:ring-foreground/20",
      )}
    >
      <span
        className={cn(
          "relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl",
          ROOM_TONES[item.room].chip,
        )}
      >
        <Icon className="h-[1.15rem] w-[1.15rem]" aria-hidden />
        {item.urgent && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-primary ring-2 ring-background" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[0.66rem] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
          Continue your Duo
        </span>
        <span className="block truncate text-sm font-semibold">
          {item.title} <span className="font-normal text-muted-foreground">· {item.detail}</span>
        </span>
      </span>
      <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-primary-ink">
        {item.cta} <ArrowRight className="h-3.5 w-3.5" aria-hidden />
      </span>
    </motion.button>
  );
}

/** The one experience worth doing next, and why. */
export function FeaturedExperience({
  experience,
  onOpen,
}: {
  experience: DuoExperience;
  onOpen: OpenExperience;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const room = ROOMS[experience.room];
  const Icon = experience.activity ? ACTIVITY_ICONS[experience.activity] : ROOM_ICONS[experience.room];
  return (
    <motion.button
      ref={ref}
      type="button"
      onClick={() => onOpen(experience.room, experience.activity, ref.current)}
      whileTap={{ scale: 0.985 }}
      className="gradient-duo relative block w-full overflow-hidden rounded-[1.6rem] p-5 text-left text-white shadow-[0_18px_40px_-18px_hsl(330_45%_25%/0.7)]"
    >
      <span className="glow pointer-events-none absolute -right-16 -top-20 h-56 w-56 text-primary/45" aria-hidden />
      <span className="relative flex items-center gap-2 text-[0.64rem] font-semibold uppercase tracking-[0.18em] text-white/70">
        <Icon className="h-3.5 w-3.5" aria-hidden />
        {room.category} · {experience.activity ? ACTIVITIES[experience.activity].title : room.title}
      </span>
      <span className="relative mt-2 block font-display text-[1.65rem] leading-tight">{experience.title}</span>
      <span className="relative mt-1 block text-[0.85rem] text-white/75">{room.description}</span>
      <span className="relative mt-3 flex items-start gap-1.5 text-[0.8rem] leading-snug text-white/85">
        <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-200" aria-hidden />
        {experience.reason}
      </span>
      <span className="relative mt-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-5 text-sm font-semibold text-foreground">
        Start <ArrowRight className="h-4 w-4" aria-hidden />
      </span>
    </motion.button>
  );
}

/** A brand-new Duo: three easy ways in instead of every room at once. */
export function StarterPicks({
  recommended,
  onOpen,
}: {
  recommended: DuoRoomId;
  onOpen: OpenExperience;
}) {
  const picks: { room: DuoRoomId; activity: ActivityKind | null; label: string }[] = [
    { room: "games", activity: "this_or_that", label: "This or That" },
    { room: "music", activity: null, label: "Music Room" },
    { room: "questions", activity: "our_questions", label: "Questions" },
  ];
  return (
    <div className="gradient-duo relative overflow-hidden rounded-[1.6rem] p-5 text-white shadow-[0_18px_40px_-18px_hsl(330_45%_25%/0.7)]">
      <span className="glow pointer-events-none absolute -left-16 -top-24 h-60 w-60 text-primary/45" aria-hidden />
      <p className="relative font-display text-[1.55rem] leading-tight">Your Duo is just getting started.</p>
      <p className="relative mt-1.5 text-sm text-white/75">Pick something easy and see where it goes.</p>
      <ul className="relative mt-4 space-y-2">
        {picks.map((pick) => (
          <StarterPick
            key={pick.label}
            {...pick}
            recommended={pick.room === recommended}
            onOpen={onOpen}
          />
        ))}
      </ul>
    </div>
  );
}

function StarterPick({
  room,
  activity,
  label,
  recommended,
  onOpen,
}: {
  room: DuoRoomId;
  activity: ActivityKind | null;
  label: string;
  recommended: boolean;
  onOpen: OpenExperience;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const Icon = activity ? ACTIVITY_ICONS[activity] : ROOM_ICONS[room];
  return (
    <li>
      <motion.button
        ref={ref}
        type="button"
        whileTap={{ scale: 0.98 }}
        onClick={() => onOpen(room, activity, ref.current)}
        className="flex min-h-14 w-full items-center gap-3 rounded-2xl bg-white/10 px-3.5 text-left ring-1 ring-white/10 transition-colors hover:bg-white/15"
      >
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15">
          <Icon className="h-4 w-4" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[0.92rem] font-semibold">{label}</span>
          <span className="block truncate text-[0.72rem] text-white/65">{ROOMS[room].headline}</span>
        </span>
        {recommended && (
          <span className="shrink-0 rounded-full bg-amber-200/90 px-2 py-0.5 text-[0.6rem] font-bold uppercase tracking-wider text-foreground">
            Recommended
          </span>
        )}
        <ChevronRight className="h-4 w-4 shrink-0 text-white/60" aria-hidden />
      </motion.button>
    </li>
  );
}

/** "Explore your Duo": the rooms, as a touch-friendly horizontal rail. */
export function RoomRail({
  rooms,
  reasons,
  partnerRoom,
  onOpen,
}: {
  rooms: readonly DuoRoomId[];
  reasons: Partial<Record<DuoRoomId, string>>;
  /** The room the partner is in, if any. */
  partnerRoom: DuoRoomId | null;
  onOpen: OpenExperience;
}) {
  return (
    <ul className="no-scrollbar -mx-4 flex snap-x gap-2.5 overflow-x-auto px-4 pb-2" aria-label="Rooms">
      {rooms.map((room, i) => (
        <RoomCard
          key={room}
          room={room}
          reason={reasons[room]}
          here={partnerRoom === room}
          index={i}
          onOpen={onOpen}
        />
      ))}
    </ul>
  );
}

function RoomCard({
  room,
  reason,
  here,
  index,
  onOpen,
}: {
  room: DuoRoomId;
  reason: string | undefined;
  here: boolean;
  index: number;
  onOpen: OpenExperience;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const info = ROOMS[room];
  const Icon = ROOM_ICONS[room];
  return (
    <motion.li
      className="shrink-0 snap-start"
      initial={{ opacity: 0, x: 16 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ delay: 0.05 + index * 0.05, duration: 0.35 }}
    >
      <motion.button
        ref={ref}
        type="button"
        onClick={() => onOpen(room, null, ref.current)}
        whileTap={{ scale: 0.96 }}
        aria-label={`${info.title}. ${info.headline}${reason ? ` Recommended because ${reason.toLowerCase()}` : ""}`}
        className="flex h-[10.5rem] w-[9.25rem] flex-col rounded-[1.4rem] bg-card/90 p-3.5 text-left ring-1 ring-border transition-[box-shadow] duration-200 hover:shadow-[0_12px_28px_-14px_hsl(330_40%_30%/0.45)]"
      >
        <span className="flex items-start justify-between">
          <span className={cn("flex h-10 w-10 items-center justify-center rounded-2xl", ROOM_TONES[room].chip)}>
            <Icon className="h-[1.15rem] w-[1.15rem]" aria-hidden />
          </span>
          {here ? (
            <span className="rounded-full bg-emerald-500/12 px-2 py-0.5 text-[0.58rem] font-bold uppercase tracking-wider text-emerald-700">
              Here now
            </span>
          ) : (
            reason && (
              <span className="rounded-full bg-primary/10 px-2 py-0.5 whitespace-nowrap text-[0.58rem] font-bold uppercase tracking-wider text-primary-ink">
                For you two
              </span>
            )
          )}
        </span>
        <span className="mt-auto text-[0.6rem] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
          {info.category}
        </span>
        <span className="text-[0.95rem] font-semibold leading-tight">{info.title}</span>
        <span className="mt-0.5 line-clamp-2 text-[0.72rem] leading-snug text-muted-foreground">
          {reason ?? info.headline}
        </span>
      </motion.button>
    </motion.li>
  );
}
