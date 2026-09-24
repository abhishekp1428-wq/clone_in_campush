import { Link } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { Logo } from "@/components/brand/Logo";
import { COLLEGE_NAME } from "@/config/campus";
import { cn } from "@/lib/utils";
import { NAV_LINKS } from "../data";
import { CONTAINER } from "../tokens";

// Each link is a 40px-tall row, so it's an easy target for a thumb.
const linkClass =
  "inline-flex min-h-10 items-center text-sm text-foreground/65 outline-none transition-colors hover:text-foreground focus-visible:text-foreground focus-visible:underline";

export function LandingFooter() {
  return (
    <footer className="border-t border-border bg-background">
      {/* Phones: the brand across the top, the two link groups side by side. */}
      <div className={cn(CONTAINER, "grid grid-cols-2 gap-x-6 gap-y-8 py-12 sm:grid-cols-[1.6fr_1fr_1fr] sm:gap-10 sm:py-14")}>
        <div className="col-span-2 sm:col-span-1">
          <Logo markClass="h-8 w-8" />
          <p className="mt-4 font-display text-xl">Meet someone worth knowing.</p>
          <p className="mt-1 text-sm text-muted-foreground">Made for {COLLEGE_NAME}.</p>
        </div>
        <nav aria-label="On this page">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Explore</p>
          <ul className="mt-2">
            {NAV_LINKS.map((link) => (
              <li key={link.id}>
                <a href={`#${link.id}`} className={linkClass}>
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <nav aria-label="Get started">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Get started</p>
          <ul className="mt-2">
            <li>
              <Link to={ROUTES.signup} className={linkClass}>
                Join Campus Crush
              </Link>
            </li>
            <li>
              <Link to={ROUTES.login} className={linkClass}>
                Log in
              </Link>
            </li>
          </ul>
        </nav>
      </div>
      <div
        className={cn(
          CONTAINER,
          "flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-t border-border py-4 text-xs text-muted-foreground",
        )}
      >
        <span className="py-2">© 2026 Campus Crush</span>
        <nav aria-label="About Campus Crush" className="-mx-2 flex flex-wrap">
          {[
            { to: ROUTES.privacy, label: "Privacy" },
            { to: ROUTES.guidelines, label: "Community guidelines" },
            { to: ROUTES.help, label: "Help" },
          ].map((link) => (
            <Link
              key={link.to}
              to={link.to}
              className="inline-flex min-h-11 items-center px-2 outline-none transition-colors hover:text-foreground focus-visible:text-foreground focus-visible:underline"
            >
              {link.label}
            </Link>
          ))}
        </nav>
      </div>
    </footer>
  );
}
