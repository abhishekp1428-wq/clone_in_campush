import { cn } from "@/lib/utils";
import { ANCHOR, CONTAINER, FIELD, SECTION_Y, TYPE } from "../tokens";

const REASONS = [
  {
    title: "Only your campus.",
    line: "One college, checked three ways: its email, a live human check and a college ID. Nobody here is passing through.",
  },
  {
    title: "You see why.",
    line: "Every card says what you share, in plain words. Never a percentage, never a mystery score.",
  },
  {
    title: "A match opens a room.",
    line: "You get a private Duo with things to do together, so neither of you has to think of an opener.",
  },
] as const;

/** The problem, said loudly: a hard cut from the board to a whole sheet of marigold. */
export function Why() {
  const f = FIELD.marigold;
  return (
    <section id="why" aria-labelledby="why-title" className={cn(f.bg, SECTION_Y, ANCHOR)}>
      <div className={CONTAINER}>
        <h2 id="why-title" className={cn(TYPE.shout, "max-w-[11em]")}>
          You've shared a canteen for a year.
        </h2>
        <p className={cn(TYPE.lead, "mt-6 max-w-[34em] font-medium sm:mt-9")}>
          You know their laugh, their usual table, how they're always late to the 9 am. You don't
          know their name. Social apps won't fix that, they just give you followers. Dating apps show
          you strangers from across the city, and the chat dies at “hey”.
        </p>
        <ul className={cn("mt-12 grid grid-cols-1 border-t-2 sm:mt-16 lg:grid-cols-3", f.line)}>
          {REASONS.map((reason, i) => (
            <li
              key={reason.title}
              className={cn(
                "border-b-2 py-6 lg:border-b-0 lg:py-7",
                f.line,
                i > 0 && "lg:border-l-2 lg:pl-8",
                i < REASONS.length - 1 && "lg:pr-8",
              )}
            >
              <h3 className="font-display text-[1.75rem] leading-[1.1]">{reason.title}</h3>
              <p className={cn(TYPE.body, "mt-2 max-w-[28em]")}>{reason.line}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
