import { AnimatePresence, motion, useMotionValueEvent, useScroll } from "framer-motion";
import { Menu, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Logo } from "@/components/brand/Logo";
import { cn } from "@/lib/utils";
import { GetAppButton } from "../components/GetApp";
import { NAV_LINKS } from "../data";
import { useActiveSection } from "../hooks/useActiveSection";
import { CONTAINER, EASE } from "../tokens";

const NAV_IDS = NAV_LINKS.map((link) => link.id);

/**
 * A solid strip of board along the top, so the poster fields below can cut hard
 * right up to it. (Solid, not a live blur: a backdrop blur over moving content
 * repaints every frame on mid-range phones.) On phones the links fold into a menu.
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
        "bg-background transition-shadow duration-300",
        (scrolled || menuOpen) && "shadow-[0_1px_0_hsl(var(--border))]",
      )}
    >
      <nav aria-label="Main" className={cn(CONTAINER, "flex h-16 items-center justify-between gap-2 sm:gap-6")}>
        <a
          href="#top"
          aria-label="Campus Crush, back to top"
          className="min-w-0 flex-1 rounded-xl outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
        >
          {/* Get app and the menu always fit; the wordmark takes what's left. On the
              narrowest phones (360 px is the common Android width) it steps down a
              size. When it still doesn't fit, which a phone's font size can cause at
              any width, it wraps onto a second line that's out of sight, and only the
              mark stays: never half a word, never a button pushed off the screen. */}
          <Logo
            markClass="h-7 w-7 shrink-0 min-[420px]:h-8 min-[420px]:w-8"
            className="flex h-9 w-full flex-wrap content-start gap-x-1.5 gap-y-4 overflow-hidden min-[420px]:gap-x-2.5 [&>span:last-child]:whitespace-nowrap [&>span:last-child]:text-[1.15rem] [&>span:last-child]:leading-9 min-[420px]:[&>span:last-child]:text-[1.4rem]"
          />
        </a>

        <ul className="hidden items-center gap-8 md:flex">
          {NAV_LINKS.map((link) => (
            <li key={link.id}>
              <a
                href={`#${link.id}`}
                aria-current={active === link.id ? "true" : undefined}
                className={cn(
                  "group relative py-2 text-[1rem] font-medium outline-hidden transition-colors focus-visible:text-foreground",
                  active === link.id ? "text-foreground" : "text-foreground/75 hover:text-foreground",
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

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
          <GetAppButton tone="paper" className="shrink-0 whitespace-nowrap px-3 min-[420px]:px-4 [&>svg]:hidden sm:[&>svg]:block">
            Get app
          </GetAppButton>
          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            aria-controls="landing-menu"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            className="flex h-11 w-11 items-center justify-center rounded-full ring-1 ring-foreground/30 outline-hidden transition-transform active:scale-95 focus-visible:ring-2 focus-visible:ring-ring md:hidden"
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
            className="border-t border-border bg-background card-shadow md:hidden"
          >
            <ul className={cn(CONTAINER, "py-5 pb-[max(2rem,env(safe-area-inset-bottom))]")}>
              {NAV_LINKS.map((link) => (
                <li key={link.id}>
                  <a
                    href={`#${link.id}`}
                    onClick={() => setMenuOpen(false)}
                    className="block py-3 font-display text-[1.75rem] leading-tight outline-hidden focus-visible:text-primary-ink active:text-primary-ink"
                  >
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
