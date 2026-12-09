import type { JSX } from "react";
import { Link, useLocation } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { Logo } from "@/components/brand/Logo";
import About from "@/pages/About";
import ChildSafety from "@/pages/ChildSafety";
import Contact from "@/pages/Contact";
import DeleteAccount from "@/pages/DeleteAccount";
import Guidelines from "@/pages/Guidelines";
import Help from "@/pages/Help";
import Privacy from "@/pages/Privacy";
import Refunds from "@/pages/Refunds";
import Terms from "@/pages/Terms";
import { GetAppButton, GetAppProvider } from "./components/GetApp";

const PAGES: Readonly<Record<string, () => JSX.Element>> = {
  [ROUTES.help]: Help,
  [ROUTES.privacy]: Privacy,
  [ROUTES.guidelines]: Guidelines,
  [ROUTES.terms]: Terms,
  [ROUTES.refunds]: Refunds,
  [ROUTES.contact]: Contact,
  [ROUTES.about]: About,
  [ROUTES.childSafety]: ChildSafety,
  [ROUTES.deleteAccount]: DeleteAccount,
};

/**
 * Help, the legal pages and the Community guidelines on the website. They have
 * to stay public, for people deciding whether to join, because a privacy notice
 * must be readable before anyone installs anything, and because Google Play
 * checks the privacy policy, child safety standards and account deletion page
 * are published.
 * So they're ordinary web pages here, and never the app's phone frame.
 */
export default function WebReading() {
  const { pathname } = useLocation();
  const Page = PAGES[pathname] ?? Guidelines;

  return (
    <GetAppProvider>
      <div className="web-reading min-h-screen bg-background text-foreground">
        <header className="mx-auto flex h-16 w-full max-w-176 items-center justify-between gap-2 px-4 pt-[env(safe-area-inset-top)]">
          <Link
            to={ROUTES.root}
            aria-label="Campus Crush home"
            className="min-w-0 flex-1 rounded-xl outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
          >
            {/* As on the landing page's nav: Get app always fits, and the wordmark
                takes what's left. When a phone's large text leaves it too little, it
                wraps onto a line out of sight and only the mark stays: never half a
                word, never Get app pushed off the screen. */}
            <Logo
              markClass="h-8 w-8 shrink-0"
              className="flex h-9 w-full flex-wrap content-start gap-x-2.5 gap-y-4 overflow-hidden [&>span:last-child]:whitespace-nowrap [&>span:last-child]:leading-9"
            />
          </Link>
          <GetAppButton tone="paper" className="shrink-0 whitespace-nowrap px-4">
            Get app
          </GetAppButton>
        </header>
        <Page />
      </div>
    </GetAppProvider>
  );
}
