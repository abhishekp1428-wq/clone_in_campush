import { Link, useLocation } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { Logo } from "@/components/brand/Logo";
import Guidelines from "@/pages/Guidelines";
import Help from "@/pages/Help";
import Privacy from "@/pages/Privacy";
import { GetAppButton, GetAppProvider } from "./components/GetApp";

/**
 * Help, Privacy and the Community guidelines on the website. They have to stay
 * public, for people deciding whether to join and because a privacy notice must
 * be readable before anyone installs anything. So they're ordinary web pages
 * here, and never the app's phone frame.
 */
export default function WebReading() {
  const { pathname } = useLocation();
  const Page = pathname === ROUTES.help ? Help : pathname === ROUTES.privacy ? Privacy : Guidelines;

  return (
    <GetAppProvider>
      <div className="web-reading min-h-screen bg-background text-foreground">
        <header className="mx-auto flex h-16 w-full max-w-[44rem] items-center justify-between px-4 pt-[env(safe-area-inset-top)]">
          <Link
            to={ROUTES.root}
            aria-label="Campus Crush home"
            className="rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Logo markClass="h-8 w-8" />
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
