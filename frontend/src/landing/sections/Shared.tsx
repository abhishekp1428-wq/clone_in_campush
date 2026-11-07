import { cn } from "@/lib/utils";
import { PaperPortrait } from "../art/PaperPortrait";
import { SampleTag, Sticker, Tape } from "../components/Paper";
import { CONTAINER, FIELD, SECTION_Y, TYPE } from "../tokens";

/** The app's own wording for shared context (lib/sharedContext.ts). */
const STICKERS = [
  { text: "You both chose Campus walk", tone: "marigold", tilt: -4, place: "left-[-4%] top-[9%]" },
  { text: "3 shared interests", tone: "paper", tilt: 3, place: "right-[-5%] top-[34%]" },
  { text: "You're both library regulars", tone: "rani", tilt: -2, place: "left-[-6%] top-[60%]" },
  { text: "Looking for the same thing", tone: "paper", tilt: 2, place: "right-[-3%] top-[83%]" },
] as const;

/** Discover's idea, shown rather than listed: one person, and the reasons stuck around them. */
export function Shared() {
  const f = FIELD.board;
  return (
    <section aria-labelledby="zero-title" className={cn(f.bg, SECTION_Y, "overflow-hidden")}>
      <div className={cn(CONTAINER, "grid grid-cols-1 items-center gap-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-24")}>
        <div>
          <h2 id="zero-title" className={TYPE.h2}>
            You don't start from zero.
          </h2>
          <p className={cn(TYPE.lead, f.muted, "mt-5 max-w-[30em]")}>
            Discover shows you one person at a time, and tells you what you already have in common
            before you decide. Your campus walk, your library corner, your idea of a good first
            hangout. What overlaps is your opener.
          </p>
          <p className="font-shout mt-8 text-[clamp(2rem,6vw,3.1rem)] uppercase leading-none text-marigold">
            No scores. No percentages.
          </p>
        </div>

        <div className="relative mx-auto w-full max-w-[20rem] sm:max-w-[23rem]">
          <div className="relative aspect-[3/4] rotate-[1.5deg]">
            <Tape />
            <div className="h-full overflow-hidden rounded-[1.1rem] card-shadow">
              <PaperPortrait
                person="meher"
                label="Cut-paper drawing of Meher, a made-up student with her hair in a high bun"
              />
            </div>
            <SampleTag className="absolute bottom-3 left-3" />
          </div>
          {STICKERS.map((sticker, i) => (
            <span key={sticker.text} className={cn("absolute", sticker.place)}>
              <Sticker tone={sticker.tone} tilt={sticker.tilt} delay={0.15 + i * 0.12}>
                {sticker.text}
              </Sticker>
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
