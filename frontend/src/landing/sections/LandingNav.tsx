import { AnimatePresence, motion, useMotionValueEvent, useScroll } from "framer-motion";
import { Menu, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { Logo } from "@/components/brand/Logo";
import { cn } from "@/lib/utils";
import { CtaLink } from "../components/CtaLink";
import { NAV_LINKS } from "../data";
import { useActiveSection } from "../hooks/useActiveSection";
import { CONTAINER, EASE } from "../tokens";

const NAV_IDS = NAV_LINKS.map((link) => link.id);

/**
 * A quiet bar: transparent over the hero, a solid paper strip once you scroll.
 * (Solid, not a live blur: a backdrop blur over moving content repaints every
 * frame on mid-range phones.) On phones the links fold into a menu.
 */
export function LandingNav({ sectionsReady }: { sectionsReady: boolean }) {
  const { scrollY } = useScroll();
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const active = useActiveSection(NAV_IDS, sectionsReady);

  // Only re-render when the bar actually changes state, not on every pixel.
  useMotionValueEvent(scrollY, "change", (y) => {
    const next = y > 12;
    if (next !== scrolled) setScrolled(next);
  });

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  return (
    <header
      className={cn(
        // The viewport is `viewport-fit=cover`, so the page runs under the
        // status bar and notch. Anything pinned to the top must sit below it
        // or it lands on the clock and the battery.
        "fixed inset-x-0 top-0 z-50 pt-[env(safe-area-inset-top)]",
        "transition-[background-color,box-shadow] duration-300",
        scrolled || menuOpen ? "bg-background shadow-[0_1px_0_hsl(var(--border))]" : "bg-transparent",
      )}
    >
      <nav aria-label="Main" className={cn(CONTAINER, "flex h-16 items-center justify-between gap-3 sm:gap-6")}>
        <a
          href="#top"
          aria-label="Campus Crush, back to top"
          className="rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <Logo markClass="h-8 w-8" />
        </a>

        <ul className="hidden items-center gap-8 md:flex">
          {NAV_LINKS.map((link) => (
            <li key={link.id}>
              <a
                href={`#${link.id}`}
                aria-current={active === link.id ? "true" : undefined}
                className={cn(
                  "group relative py-2 text-sm font-medium outline-none transition-colors focus-visible:text-foreground",
                  active === link.id ? "text-foreground" : "text-foreground/60 hover:text-foreground",
                )}
              >
                {link.label}
                <span
                  aria-hidden
                  className={cn(
                    "absolute inset-x-0 -bottom-0.5 h-px origin-left bg-primary transition-transform duration-300 ease-out",
                    active === link.id ? "scale-x-100" : "scale-x-0 group-hover:scale-x-100",
                  )}
                />
              </a>
            </li>
          ))}
        </ul>

        <div className="flex items-center gap-2 sm:gap-3">
          <Link
            to="/admin"
            className="hidden rounded-full border border-purple-500/20 bg-purple-500/5 px-3 py-1.5 text-xs font-semibold text-purple-600 dark:text-purple-400 transition-all hover:bg-purple-500/10 hover:border-purple-500/30 sm:inline-flex items-center gap-1.5"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
            Executive Portal
          </Link>
          <Link
            to={ROUTES.login}
            className="hidden rounded-full px-2 py-2 text-sm font-medium text-foreground/70 outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary sm:inline-block"
          >
            Log in
          </Link>
          {/* On a phone it's just "Join", arrow-less, so the wordmark keeps its
              one line down to 360px wide. */}
          <CtaLink to={ROUTES.signup} className="min-h-11 px-4 text-xs font-semibold sm:text-sm [&>svg]:hidden sm:[&>svg]:block">
            <span className="sm:hidden">Join</span>
            <span className="hidden sm:inline">Join your campus</span>
          </CtaLink>
          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            aria-controls="landing-menu"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            className="flex h-11 w-11 items-center justify-center rounded-full ring-1 ring-foreground/15 outline-none transition-transform active:scale-95 focus-visible:ring-2 focus-visible:ring-primary md:hidden"
          >
            {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </nav>

      <AnimatePresence>
        {menuOpen && (
          <motion.div
            id="landing-menu"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.25, ease: EASE }}
            className="border-t border-border bg-background/98 shadow-xl backdrop-blur-md md:hidden"
          >
            <ul className={cn(CONTAINER, "py-5 pb-[max(2rem,env(safe-area-inset-bottom))]")}>
              {NAV_LINKS.map((link) => (
                <li key={link.id}>
                  <a
                    href={`#${link.id}`}
                    onClick={() => setMenuOpen(false)}
                    className="block py-3 font-display text-[1.6rem] leading-tight outline-none focus-visible:text-primary active:text-primary"
                  >
                    {link.label}
                  </a>
                </li>
              ))}
              <li className="mt-3 border-t border-border pt-4">
                <Link
                  to="/admin"
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center gap-2 py-2 text-[1rem] font-semibold text-purple-600 dark:text-purple-400"
                >
                  <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                  Executive Portal (C-Suite)
                </Link>
              </li>
              <li>
                <Link
                  to={ROUTES.login}
                  onClick={() => setMenuOpen(false)}
                  className="block py-2 text-[1rem] font-medium text-foreground/80 active:text-foreground"
                >
                  Log in
                </Link>
              </li>
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
