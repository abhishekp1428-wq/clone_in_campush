import { motion } from "framer-motion";
import { Compass, Feather, Heart, Images, User, type LucideIcon } from "lucide-react";
import { Link, Outlet, useLocation } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { matchesBadgeCount } from "@/lib/duo";
import { EASE_OUT_QUINT, SPRING } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { useApp } from "@/state/useApp";

interface NavItemConfig {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Other paths that belong to this tab. */
  alsoActiveOn?: readonly string[];
}

/**
 * Campus = everyone's photos from today, to like or play a game over (where
 * the app opens); Discover = people you haven't met yet; Matches = people you
 * have (and who like you); Confessions = the anonymous wall; Profile = you.
 */
const NAV_ITEMS: readonly NavItemConfig[] = [
  { to: ROUTES.campus, label: "Campus", icon: Images },
  { to: ROUTES.discover, label: "Discover", icon: Compass },
  { to: ROUTES.matches, label: "Matches", icon: Heart },
  { to: ROUTES.confessions, label: "Confessions", icon: Feather },
  {
    to: ROUTES.profile,
    label: "Profile",
    icon: User,
    alsoActiveOn: [ROUTES.editProfile, ROUTES.settings, ROUTES.preferences, ROUTES.plan],
  },
];

interface NavItemProps {
  item: NavItemConfig;
  active: boolean;
  badge: number;
}

function NavItem({ item, active, badge }: NavItemProps) {
  const Icon = item.icon;
  return (
    <Link
      to={item.to}
      aria-current={active ? "page" : undefined}
      aria-label={badge > 0 ? `${item.label}, ${badge} new` : item.label}
      className="relative flex min-h-14 flex-1 flex-col items-center justify-center gap-1 py-2"
    >
      <span className="relative flex h-9 w-12 items-center justify-center">
        {/* The active tab's pill springs in; its icon gives a small hop. */}
        <motion.span
          aria-hidden
          className="absolute inset-0 rounded-full bg-primary/12"
          initial={false}
          animate={active ? { scale: 1, opacity: 1 } : { scale: 0.5, opacity: 0 }}
          transition={SPRING.snap}
        />
        <motion.span
          className="relative"
          initial={false}
          animate={active ? { y: [0, -3, 0], scale: [1, 1.1, 1] } : { y: 0, scale: 1 }}
          transition={{ duration: 0.42, ease: EASE_OUT_QUINT }}
        >
          <Icon
            className={cn(
              "h-[1.35rem] w-[1.35rem] transition-colors",
              active ? "text-primary-ink" : "text-muted-foreground",
            )}
            strokeWidth={2}
          />
        </motion.span>
        {badge > 0 && (
          // Pops each time the count changes.
          <motion.span
            key={badge}
            initial={{ scale: 0.4 }}
            animate={{ scale: 1 }}
            transition={{ type: "spring", stiffness: 520, damping: 24 }}
            className="absolute right-0.5 top-0 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary-strong px-1 text-[0.58rem] font-bold text-primary-foreground ring-2 ring-card"
          >
            {badge}
          </motion.span>
        )}
      </span>
      <span
        className={cn(
          "text-[0.66rem] font-medium transition-colors",
          active ? "text-foreground" : "text-muted-foreground",
        )}
      >
        {item.label}
      </span>
    </Link>
  );
}

/** Layout for the signed-in tabs: animated page content plus the floating bottom nav. */
export function AppShell() {
  const location = useLocation();
  const { duos } = useApp();
  const matchesBadge = matchesBadgeCount(duos);

  const isActive = (item: NavItemConfig) =>
    location.pathname.startsWith(item.to) ||
    (item.to === ROUTES.campus && location.pathname === ROUTES.root) ||
    (item.alsoActiveOn ?? []).some((path) => location.pathname.startsWith(path));

  return (
    <div className="min-h-app bg-background">
      <main>
        <div className="mx-auto min-h-app w-full max-w-2xl">
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18, ease: [0.2, 0.8, 0.2, 1] }}
            // Clears the floating nav, which grows by the home-indicator inset.
            // Keep in step with .min-h-app-tab in index.css.
            className="min-h-app pb-[calc(6rem+env(safe-area-inset-bottom))]"
          >
            <Outlet />
          </motion.div>
        </div>
      </main>

      <nav aria-label="Main" className="fixed inset-x-3 bottom-3 z-30">
        <div className="glass mx-auto flex max-w-md items-stretch rounded-[1.4rem] border border-border px-1.5 pb-[env(safe-area-inset-bottom)] card-shadow">
          {NAV_ITEMS.map((item) => (
            <NavItem
              key={item.to}
              item={item}
              active={isActive(item)}
              badge={item.to === ROUTES.matches ? matchesBadge : 0}
            />
          ))}
        </div>
      </nav>
    </div>
  );
}
