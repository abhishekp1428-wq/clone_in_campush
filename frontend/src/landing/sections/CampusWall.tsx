import { Clock, Heart } from "lucide-react";
import { cn } from "@/lib/utils";
import { ChaiScene, RoofScene } from "../art/Scenes";
import { PaperPortrait, type SampleId } from "../art/PaperPortrait";
import { SampleTag } from "../components/Paper";
import { CONTAINER, FIELD, SECTION_Y, TYPE } from "../tokens";

const STORIES: readonly SampleId[] = ["zoya", "arjun", "kavya", "harman"];

function SamplePost() {
  return (
    <div className="mx-auto w-full max-w-[21rem] rounded-[1.25rem] bg-card p-3 card-shadow ring-1 ring-border">
      <ul className="flex items-center gap-2.5 px-1 pb-3 pt-1">
        {STORIES.map((person) => (
          <li key={person} className="h-[3.25rem] w-[3.25rem] shrink-0 overflow-hidden rounded-full ring-2 ring-primary ring-offset-2 ring-offset-card">
            <PaperPortrait person={person} />
          </li>
        ))}
        <li className="ml-auto">
          <SampleTag />
        </li>
      </ul>
      <div className="relative aspect-[4/5] overflow-hidden rounded-[0.8rem]">
        <RoofScene />
        <span className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-ink/80 px-2.5 py-1 text-[0.82rem] font-semibold text-paper">
          <Clock className="h-3.5 w-3.5" aria-hidden />
          23h left
        </span>
      </div>
      <p className="flex items-start gap-2 px-1 pb-1 pt-2.5 text-[1rem] leading-snug">
        <Heart className="mt-0.5 h-5 w-5 shrink-0 text-primary-ink" aria-hidden />
        Golden hour from the hostel roof.
      </p>
    </div>
  );
}

/** The part of the app that isn't about matching at all. */
export function CampusWall() {
  const f = FIELD.board;
  return (
    <section aria-labelledby="campus-title" className={cn(f.bg, SECTION_Y, "overflow-hidden border-t border-border")}>
      <div className={CONTAINER}>
        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-20">
          <div>
            <h2 id="campus-title" className={TYPE.h2}>
              The whole campus, gone by tomorrow.
            </h2>
            <p className={cn(TYPE.lead, f.muted, "mt-5 max-w-[30em]")}>
              Campus is today's photos from everyone at your college. Every post disappears after 24
              hours, only you see how many people liked yours, and nothing here turns into a match.
              It's just your campus, being your campus.
            </p>
          </div>
          <div className="relative">
            <span className="absolute right-[4%] top-[12%] hidden h-52 w-40 rotate-6 overflow-hidden rounded-[0.8rem] card-shadow sm:block lg:right-[-2%]">
              <ChaiScene />
            </span>
            <div className="relative">
              <SamplePost />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
