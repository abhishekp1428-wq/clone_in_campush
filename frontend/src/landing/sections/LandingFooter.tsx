import { Link } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { Logo } from "@/components/brand/Logo";
import { cn } from "@/lib/utils";
import { NAV_LINKS } from "../data";
import { GetAppButton } from "../components/GetApp";
import { CONTAINER } from "../tokens";

const linkClass =
  "inline-flex min-h-11 items-center text-[1.025rem] text-muted-foreground outline-hidden transition-colors hover:text-foreground focus-visible:text-foreground focus-visible:underline";

const groupTitle = "font-title text-[1rem] text-foreground";

export function LandingFooter() {
  return (
    <footer className="bg-background">
      <div className={cn(CONTAINER, "grid grid-cols-2 gap-x-6 gap-y-9 py-12 sm:py-16 lg:grid-cols-[1.5fr_1fr_1fr]")}>
        <div className="col-span-2 lg:col-span-1">
          <Logo markClass="h-9 w-9" />
          <p className="mt-4 max-w-[22em] text-[1.075rem] leading-snug text-muted-foreground">
            The social and dating app for your campus. Meet someone worth knowing.
          </p>
          <p className="mt-3 text-[1rem] text-muted-foreground">
            A{" "}
            <a
              href="https://sixsevnsocials.com"
              className="font-semibold text-foreground underline underline-offset-4 outline-hidden focus-visible:text-primary-ink"
            >
              SixSevnSocials
            </a>{" "}
            product.
          </p>
          <GetAppButton tone="paper" className="mt-5" />
        </div>
        <nav aria-label="On this page">
          <h2 className={groupTitle}>Explore</h2>
          <ul className="mt-1.5">
            {NAV_LINKS.map((link) => (
              <li key={link.id}>
                <a href={`#${link.id}`} className={linkClass}>
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <nav aria-label="Help and policies">
          <h2 className={groupTitle}>Good to know</h2>
          <ul className="mt-1.5">
            {[
              { to: ROUTES.help, label: "Help" },
              { to: ROUTES.privacy, label: "Privacy" },
              { to: ROUTES.terms, label: "Terms of use" },
              { to: ROUTES.refunds, label: "Cancellation and refunds" },
              { to: ROUTES.guidelines, label: "Community guidelines" },
              { to: ROUTES.childSafety, label: "Child safety" },
              { to: ROUTES.deleteAccount, label: "Delete your account" },
              { to: ROUTES.about, label: "About us" },
              { to: ROUTES.contact, label: "Contact us" },
            ].map((link) => (
              <li key={link.to}>
                <Link to={link.to} className={linkClass}>
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <p className={cn(CONTAINER, "border-t border-border py-5 text-[0.95rem] text-muted-foreground")}>
        © 2026 Campus Crush. The people on this page are made up and drawn for it. Everyone in the app
        is a real, verified student.
      </p>
    </footer>
  );
}
