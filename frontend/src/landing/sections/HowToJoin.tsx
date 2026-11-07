import { cn } from "@/lib/utils";
import { GetAppButton } from "../components/GetApp";
import { ANCHOR, CONTAINER, FIELD, SECTION_Y, TYPE } from "../tokens";

const STEPS = [
  {
    title: "Install the app",
    line: "Download it on Android, or add it to your home screen on iPhone. Everything happens in there.",
  },
  {
    title: "Show you're you",
    line: "Your college email and a six-digit code, a short camera check, then your college ID or library card.",
  },
  {
    title: "Your profile",
    line: "A few honest questions and at least two photos. It saves as you go, so stop whenever.",
  },
  {
    title: "Your campus",
    line: "Campus, Discover, Matches and Confessions. That's the app. Go say hi.",
  },
] as const;

/** Numbered because it's a real order: each step unlocks the next. */
export function HowToJoin() {
  const f = FIELD.marigold;
  return (
    <section id="how" aria-labelledby="how-title" className={cn(f.bg, SECTION_Y, ANCHOR)}>
      <div className={cn(CONTAINER, "grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-20")}>
        <div>
          <h2 id="how-title" className={TYPE.h2}>
            Four steps. The last one's the fun one.
          </h2>
          <GetAppButton tone="ink" size="lg" className="mt-7 hidden lg:inline-flex" />
        </div>
        <ol className={cn("border-t-2", f.line)}>
          {STEPS.map((step, i) => (
            <li key={step.title} className={cn("flex gap-5 border-b-2 py-5 sm:gap-8 sm:py-6", f.line)}>
              <span aria-hidden className="font-shout w-9 shrink-0 text-[2.9rem] leading-[0.95] sm:w-12 sm:text-[3.4rem]">
                {i + 1}
              </span>
              <span className="min-w-0">
                <span className="font-title block text-[1.5rem] leading-tight">{step.title}</span>
                <span className={cn(TYPE.body, "mt-1 block")}>{step.line}</span>
              </span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
