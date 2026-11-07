import { ArrowLeft, ChevronDown } from "lucide-react";
import { useContext, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { canRunApp } from "@/lib/platform";
import { AppContext } from "@/state/app-context";

interface DocumentPageProps {
  title: string;
  /** A sentence or two under the title. */
  intro?: ReactNode;
  children: ReactNode;
}

/**
 * A page for reading: Help, Privacy, the Community guidelines. Anyone can open
 * one, signed in or not, and Back returns to wherever they came from.
 */
export function DocumentPage({ title, intro, children }: DocumentPageProps) {
  const navigate = useNavigate();
  const location = useLocation();
  // On the website there is no app state at all (App.tsx loads AppProvider only
  // where the app runs), so this reads it without requiring it. Asking with
  // useApp() threw there and left Help, Privacy and the guidelines blank.
  const onboardingComplete = useContext(AppContext)?.onboardingComplete ?? false;

  const leave = () => {
    if (location.key !== "default") navigate(-1);
    else navigate(onboardingComplete && canRunApp() ? ROUTES.settings : ROUTES.root, { replace: true });
  };

  return (
    <div className="min-h-app bg-background">
      <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-border bg-background/[0.97] px-3 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <button
          type="button"
          onClick={leave}
          aria-label="Back"
          className="flex h-11 w-11 items-center justify-center rounded-full transition-colors hover:bg-card"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <h1 className="font-title text-lg">{title}</h1>
      </div>
      <div className="doc-body mx-auto max-w-md px-5 pb-[max(2.5rem,env(safe-area-inset-bottom))] pt-6">
        {intro && <p className="text-[1.075rem] leading-relaxed text-muted-foreground">{intro}</p>}
        {children}
      </div>
    </div>
  );
}

/** A titled part of a document page. */
export function DocSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-9">
      <h2 className="font-title text-[1.35rem] leading-tight">{title}</h2>
      <div className="mt-3 space-y-3 text-[1.075rem] leading-relaxed text-foreground/85">{children}</div>
    </section>
  );
}

/** One question that opens to its answer (a native disclosure: no script, fully keyboard-able). */
export function Faq({ q, children }: { q: string; children: ReactNode }) {
  return (
    <details className="group rounded-2xl bg-card ring-1 ring-border [&_summary::-webkit-details-marker]:hidden">
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 rounded-2xl px-4 py-3 text-[1.075rem] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring">
        {q}
        <ChevronDown
          className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none"
          aria-hidden
        />
      </summary>
      <div className="space-y-2 px-4 pb-4 text-[1.05rem] leading-relaxed text-muted-foreground">{children}</div>
    </details>
  );
}
