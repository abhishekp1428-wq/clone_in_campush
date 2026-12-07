import { motion, useReducedMotion } from "framer-motion";
import { Compass, Gamepad2, Heart, Images, MessageCircle, User, type LucideIcon } from "lucide-react";
import { Link, Outlet, useLocation } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { useNarrowerThanText } from "@/hooks/useNarrowerThanText";
import { matchesBadgeCount } from "@/lib/duo";
import { EASE_OUT_QUINT } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { useApp } from "@/state/useApp";
import { UpdateBar } from "./UpdateBar";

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
 * have (and who like you); Chats = every conversation, one tap from
 * anywhere; Profile = you.
 */
const NAV_ITEMS: readonly NavItemConfig[] = [
  { to: ROUTES.campus, label: "Campus", icon: Images },
  { to: ROUTES.discover, label: "Discover", icon: Compass },
  { to: ROUTES.games, label: "Games", icon: Gamepad2, alsoActiveOn: ["/games/"] },
  { to: ROUTES.matches, label: "Matches", icon: Heart },
  { to: ROUTES.chats, label: "Chats", icon: MessageCircle },
  {
    to: ROUTES.profile,
    label: "Profile",
    icon: User,
    alsoActiveOn: [ROUTES.editProfile, ROUTES.settings, ROUTES.preferences, ROUTES.plan],
  },
];

/** What the six tabs' words need, in rems as drawn: "Discover" and the rest, each with its padding. */
const NAV_WORDS_REM = 20.5;

interface NavItemProps {
  item: NavItemConfig;
  active: boolean;
  badge: number;
  /** No room for the words (large text): the icons alone, each still named for screen readers. */
  iconsOnly: boolean;
}

function NavItem({ item, active, badge, iconsOnly }: NavItemProps) {
  const Icon = item.icon;
  return (
    <Link
      to={item.to}
      aria-current={active ? "page" : undefined}
      aria-label={badge > 0 ? `${item.label}, ${badge} new` : item.label}
      // min-w-0: five tabs share the bar equally whatever the font size. Without
      // it a tab can't shrink below its label, and with a phone's font turned up
      // the row pushed the last tab (Profile) off the screen.
      className="relative flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 py-2"
    >
      <span className="relative flex h-9 w-12 max-w-full items-center justify-center">
        <motion.span
          className="relative"
          initial={false}
          animate={active ? { y: [0, -3, 0], scale: [1, 1.1, 1] } : { y: 0, scale: 1 }}
          transition={{ duration: 0.42, ease: EASE_OUT_QUINT }}
        >
          <Icon
            className={cn(
              "h-[1.35rem] w-[1.35rem] transition-colors",
              active ? "text-ink" : "text-muted-foreground",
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
            className="absolute -right-0.5 -top-1 flex h-[1.1rem] min-w-[1.1rem] items-center justify-center rounded-full bg-marigold px-1 text-[0.75rem] font-bold text-ink ring-2 ring-popover"
          >
            {badge}
          </motion.span>
        )}
      </span>
      <span
        aria-hidden={iconsOnly || undefined}
        className={cn(
          "max-w-full truncate px-0.5 text-[0.75rem] leading-none transition-colors",
          iconsOnly && "hidden",
          active ? "font-semibold text-foreground" : "font-medium text-muted-foreground",
        )}
      >
        {item.label}
      </span>
    </Link>
  );
}

/**
 * The one rani pill under the tabs. It runs across to the new tab, stretching on
 * the way like something pulled, and settles. Spring, so a quick second tap
 * redirects it mid-flight.
 */
function TravellingPill({ index, total }: { index: number; total: number }) {
  const reduce = useReducedMotion();
  if (index < 0) return null;
  return (
    <motion.span
      aria-hidden
      className="pointer-events-none absolute inset-y-0 left-1 flex justify-center pt-2"
      style={{ width: `calc((100% - 0.5rem) / ${total})` }}
      initial={false}
      animate={{ x: `${index * 100}%` }}
      transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 520, damping: 38 }}
    >
      <motion.span
        key={index}
        className="block h-9 w-12 rounded-full bg-primary"
        initial={reduce ? false : { scaleX: 1.5, scaleY: 0.82 }}
        animate={{ scaleX: 1, scaleY: 1 }}
        transition={{ type: "spring", stiffness: 420, damping: 18 }}
      />
    </motion.span>
  );
}

/** Layout for the signed-in tabs: animated page content plus the floating bottom nav. */
export function AppShell() {
  const location = useLocation();
  const { duos, clock } = useApp();
  const matchesBadge = matchesBadgeCount(duos, clock);
  // Five words need about 17rem of bar at the text size they're drawn at. With
  // less (Android's text size at 150% or more), they'd only show as "Disco…",
  // so the tabs are their icons alone, each still named by its aria-label.
  const bar = useNarrowerThanText<HTMLDivElement>(NAV_WORDS_REM);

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

      <UpdateBar />

      <nav aria-label="Main" className="fixed inset-x-3 bottom-3 z-30">
        <div
          ref={bar.ref}
          className="relative mx-auto flex max-w-md items-stretch rounded-[1.4rem] bg-popover px-1 pb-[env(safe-area-inset-bottom)] ring-1 ring-border card-shadow">
          <TravellingPill index={NAV_ITEMS.findIndex(isActive)} total={NAV_ITEMS.length} />
          {NAV_ITEMS.map((item) => (
            <NavItem
              key={item.to}
              item={item}
              active={isActive(item)}
              badge={item.to === ROUTES.matches ? matchesBadge : 0}
              iconsOnly={bar.narrow}
            />
          ))}
        </div>
      </nav>
    </div>
  );
}
