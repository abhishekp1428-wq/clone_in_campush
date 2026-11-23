import {
  Bell,
  ChevronRight,
  Gift,
  Heart,
  Pencil,
  Settings,
  Shield,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useUnreadNotifications } from "@/hooks/useNotifications";
import { ROUTES, type AppPath } from "@/app/routes";
import { Badge } from "@/components/ui/Bits";
import { SafeImage } from "@/components/ui/SafeImage";
import { planFor } from "@/config/plans";
import { formatResetDay } from "@/lib/likeQuota";
import { placeLine } from "@/lib/place";
import { useApp } from "@/state/useApp";

/** At or above this completeness the profile counts as ready. */
const READY_COMPLETENESS = 90;

const MENU: readonly { icon: LucideIcon; label: string; to: AppPath }[] = [
  { icon: Pencil, label: "Edit profile", to: ROUTES.editProfile },
  { icon: Sparkles, label: "Discovery preferences", to: ROUTES.preferences },
  { icon: Heart, label: "Likes & plan", to: ROUTES.plan },
  { icon: Bell, label: "Notifications", to: ROUTES.notifications },
  { icon: Shield, label: "Safety & privacy", to: ROUTES.settings },
  { icon: Settings, label: "Settings", to: ROUTES.settings },
];

export default function Profile() {
  const navigate = useNavigate();
  const { currentUser, plan, likeQuota } = useApp();
  const unreadNotifications = useUnreadNotifications();

  if (!currentUser) return null;

  const { completeness } = currentUser;
  const currentPlan = planFor(plan);

  return (
    <div className="px-4 pt-[max(1.5rem,calc(env(safe-area-inset-top)+0.75rem))]">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl">Profile</h1>
        <button
          type="button"
          onClick={() => navigate(ROUTES.settings)}
          aria-label="Settings"
          className="flex h-11 w-11 items-center justify-center rounded-full bg-card ring-1 ring-border tap"
        >
          <Settings className="h-4 w-4" />
        </button>
      </div>

      {/* Hero */}
      <div className="mt-5 overflow-hidden rounded-[1.6rem] card-shadow ring-1 ring-border">
        <div className="relative h-64">
          <SafeImage
            src={currentUser.photos[0]}
            alt={currentUser.name}
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-linear-to-t from-black/70 to-transparent" />
          <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between text-white">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 font-display text-2xl">
                {currentUser.name}, {currentUser.age}
              </div>
              {currentUser.username && (
                <div className="text-[0.8rem] text-white/60">@{currentUser.username}</div>
              )}
              <div className="text-sm text-white/85">
                {[currentUser.program, currentUser.year].filter(Boolean).join(" · ")}
              </div>
              <div className="truncate text-xs text-white/70">
                {placeLine(currentUser.college, currentUser.city, currentUser.campusLocation)}
              </div>
            </div>
            <button
              type="button"
              onClick={() => navigate(ROUTES.editProfile)}
              className="flex min-h-11 items-center gap-1.5 rounded-full bg-black/30 px-3.5 text-xs font-semibold transition-colors hover:bg-black/45"
            >
              <Pencil className="h-3.5 w-3.5" /> Edit
            </button>
          </div>
        </div>
        <div className="bg-card p-4">
          <p className="text-[0.95rem] leading-relaxed text-foreground/90">
            {currentUser.bio}
          </p>
          {(currentUser.semester || currentUser.graduationYear) && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {currentUser.semester && <Badge tone="gold">{currentUser.semester}</Badge>}
              {currentUser.graduationYear && (
                <Badge tone="gold">Class of {currentUser.graduationYear}</Badge>
              )}
            </div>
          )}
          <div className="mt-3 flex flex-wrap gap-1.5">
            {currentUser.interests.map((interest) => (
              <Badge key={interest} tone="primary">
                {interest}
              </Badge>
            ))}
          </div>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {currentUser.vibes.map((vibe) => (
              <Badge key={vibe} tone="plum">
                {vibe}
              </Badge>
            ))}
          </div>
        </div>
      </div>

      {/* Plan & likes */}
      <button
        type="button"
        onClick={() => navigate(ROUTES.plan)}
        className="mt-5 flex w-full items-center gap-3 rounded-2xl bg-card p-4 text-left ring-1 ring-border transition hover:ring-foreground/20"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-primary-ink">
          <Heart className="h-4 w-4 fill-current" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">
            {likeQuota === null
              ? "Likes & plan"
              : likeQuota.allowance === null
                ? `${currentPlan.name} · unlimited swaps`
                : `${currentPlan.name} · ${likeQuota.remaining} ${likeQuota.remaining === 1 ? "swap" : "swaps"} left`}
          </span>
          <span className="block text-xs text-muted-foreground">
            {likeQuota === null
              ? "Checking your likes…"
              : likeQuota.refills
                ? `Refreshes ${formatResetDay(likeQuota.periodEnd)}`
                : "Free swaps don't refill"}
          </span>
        </span>
        <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden />
      </button>

      {/* Invites */}
      <button
        type="button"
        onClick={() => navigate(ROUTES.invite)}
        className="mt-3 flex w-full items-center gap-3 rounded-2xl bg-card p-4 text-left ring-1 ring-border transition hover:ring-foreground/20"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-primary-ink">
          <Gift className="h-4 w-4" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">Invite friends</span>
          <span className="block text-xs text-muted-foreground">
            You both get bonus swaps when they join
          </span>
        </span>
        <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden />
      </button>

      {/* Completeness */}
      <div className="mt-5 rounded-2xl bg-card p-4 ring-1 ring-border">
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold">Profile completeness</span>
          <span className="text-sm font-semibold text-primary-ink">{completeness}%</span>
        </div>
        <div
          className="mt-2.5 h-2 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-label="Profile completeness"
          aria-valuenow={completeness}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className="h-full rounded-full gradient-rose transition-all"
            style={{ width: `${completeness}%` }}
          />
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          {completeness >= READY_COMPLETENESS
            ? "Looking great — you're ready to be discovered."
            : "Add a prompt or another photo to get noticed more."}
        </p>
        {completeness < READY_COMPLETENESS && (
          <button
            type="button"
            onClick={() => navigate(ROUTES.editProfile)}
            className="mt-3 inline-flex min-h-11 items-center rounded-full bg-foreground px-5 text-xs font-semibold text-background tap"
          >
            Improve profile
          </button>
        )}
      </div>

      {/* Prompts */}
      {currentUser.prompts.length > 0 && (
        <div className="mt-5 space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Prompts
          </h2>
          {currentUser.prompts.map((prompt, i) => (
            <div key={i} className="rounded-2xl bg-card p-4 ring-1 ring-border">
              <p className="font-title text-base">{prompt.q}</p>
              <p className="mt-1.5 text-sm leading-relaxed text-foreground/80">
                {prompt.a}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Menu */}
      <div className="mt-6 overflow-hidden rounded-2xl bg-card ring-1 ring-border">
        {MENU.map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={() => navigate(item.to)}
            className="flex w-full items-center gap-3 border-b border-border px-4 py-3.5 text-left last:border-0 hover:bg-muted/50"
          >
            <item.icon className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm font-medium">{item.label}</span>
            {item.to === ROUTES.notifications && unreadNotifications > 0 && (
              <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[0.77rem] font-semibold text-primary-foreground">
                {unreadNotifications > 99 ? "99+" : unreadNotifications}
              </span>
            )}
            <ChevronRight
              className={`h-4 w-4 text-muted-foreground ${
                item.to === ROUTES.notifications && unreadNotifications > 0 ? "" : "ml-auto"
              }`}
            />
          </button>
        ))}
      </div>

      <div className="h-6" />
    </div>
  );
}
