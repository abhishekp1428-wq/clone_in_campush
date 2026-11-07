import { cn } from "@/lib/utils";
import { ANCHOR, CONTAINER, FIELD, SECTION_Y, TYPE } from "../tokens";

// Only what the app actually does. No "100% safe", no "zero fake profiles".
const PROMISES = [
  {
    title: "Everyone's checked.",
    line: "A college email, a live human check and a college ID or library card. Three different locks.",
  },
  {
    title: "Your red flags stay yours.",
    line: "Some answers are never shown to anyone, and your birthday only ever appears as your age.",
  },
  {
    title: "Report or block, right there.",
    line: "It's on every profile. Blocking takes them out of Discover and ends any Duo you had.",
  },
  {
    title: "A Duo stays in the Duo.",
    line: "Only the two of you can see inside. Unmatch and it's gone for both of you.",
  },
] as const;

const NEVER = ["Scores", "Streaks", "Levels", "Rankings"] as const;

export function Safety() {
  const f = FIELD.paper;
  return (
    <section id="safety" aria-labelledby="safety-title" className={cn(f.bg, SECTION_Y, ANCHOR)}>
      <div className={CONTAINER}>
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-20">
          <div>
            <h2 id="safety-title" className={TYPE.h2}>
              Real people. Your campus. Your call.
            </h2>
            <p className={cn(TYPE.lead, f.muted, "mt-5 max-w-[26em]")}>
              It's your own college, so trust matters more here, not less.
            </p>
          </div>
          <ul className="grid grid-cols-1 gap-x-10 sm:grid-cols-2">
            {PROMISES.map((promise) => (
              <li key={promise.title} className={cn("border-t-2 py-5", f.line)}>
                <h3 className={TYPE.h3}>{promise.title}</h3>
                <p className={cn(TYPE.body, f.muted, "mt-1.5")}>{promise.line}</p>
              </li>
            ))}
          </ul>
        </div>

        <div className={cn("mt-14 border-t-2 pt-7 sm:mt-20", f.line)}>
          <p className={cn(TYPE.h3)}>What you'll never find here</p>
          <ul className="mt-3 flex flex-wrap gap-x-7 gap-y-1">
            {NEVER.map((word) => (
              <li key={word} className="font-shout text-[clamp(2.5rem,9.4vw,5.5rem)] uppercase leading-none">
                <s className="decoration-primary decoration-[0.09em]">{word}</s>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
