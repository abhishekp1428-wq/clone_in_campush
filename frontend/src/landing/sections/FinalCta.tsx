import { cn } from "@/lib/utils";
import { GetAppButton } from "../components/GetApp";
import { CONTAINER, FIELD } from "../tokens";

/** The ending: a whole sheet of rani pink and one line. */
export function FinalCta() {
  const f = FIELD.rani;
  return (
    <section id="join" aria-labelledby="join-title" className={cn(f.bg, "py-20 sm:py-28 lg:py-36")}>
      <div className={cn(CONTAINER, "flex flex-col items-start")}>
        <h2 id="join-title" className="font-display text-[clamp(3.6rem,15.5vw,10.5rem)] leading-[0.98]">
          Say hi already.
        </h2>
        <p className="mt-5 max-w-[26em] text-[1.25rem] font-medium leading-snug sm:text-[1.5rem]">
          Your campus just got interesting. Get the app, join with your college email, and see
          who's been there all along.
        </p>
        <GetAppButton tone="ink" size="lg" className="mt-8 w-full sm:w-auto" />
        <p className="mt-5 text-[1rem] font-medium">Already have it? Open Campus Crush from your home screen.</p>
      </div>
    </section>
  );
}
