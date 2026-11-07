import { motion, useInView } from "framer-motion";
import { Clock, Heart } from "lucide-react";
import { useEffect, useRef } from "react";
import { useSwing } from "@/components/motion/useSwing";
import { cn } from "@/lib/utils";
import { ChaiScene, RoofScene } from "../art/Scenes";
import { PaperPortrait, type SampleId } from "../art/PaperPortrait";
import { Pin, SampleTag } from "../components/Paper";
import { CONTAINER, FIELD, IN_VIEW, SECTION_Y, TYPE } from "../tokens";

const STORIES: readonly SampleId[] = ["zoya", "arjun", "kavya", "harman"];

const NOTES = [
  {
    text: "To the person who holds the library door every morning: I noticed.",
    sheet: "bg-marigold text-ink",
    tilt: -1.6,
    pin: "rani",
  },
  {
    text: "I've eaten the same canteen sandwich for eleven days because of who sits there.",
    sheet: "bg-primary text-ink sm:ml-10",
    tilt: 1.2,
    pin: "marigold",
  },
  {
    text: "Whoever left the note in my lab manual, please tell me which lab.",
    sheet: "bg-paper text-ink",
    tilt: -0.6,
    pin: "rani",
  },
] as const;

/** A note on its pin: it swings as it comes into view, and again when a pointer brushes it. */
function PinnedNote({ note }: { note: (typeof NOTES)[number] }) {
  const ref = useRef<HTMLLIElement>(null);
  const seen = useInView(ref, IN_VIEW);
  const { rotate, kick } = useSwing(note.tilt);

  useEffect(() => {
    if (seen) kick(note.tilt < 0 ? -44 : 44);
  }, [kick, note.tilt, seen]);

  return (
    <motion.li
      ref={ref}
      style={{ rotate, transformOrigin: "50% 1rem" }}
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") kick(event.movementX >= 0 ? 34 : -34);
      }}
      className={cn("relative rounded-[0.5rem] p-5 pt-6 card-shadow", note.sheet)}
    >
      <Pin tone={note.pin} className="left-1/2 top-2 -translate-x-1/2" />
      <p className="text-[1.15rem] font-semibold leading-snug">{note.text}</p>
    </motion.li>
  );
}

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

/** The two parts of the app that aren't about matching at all. */
export function CampusWall() {
  const f = FIELD.board;
  return (
    <section aria-labelledby="campus-title" className={cn(f.bg, SECTION_Y, "overflow-hidden border-t border-border")}>
      <div className={cn(CONTAINER, "grid grid-cols-1 gap-20 lg:gap-28")}>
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

        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-20">
          <ul className="order-2 mx-auto flex w-full max-w-[28rem] flex-col gap-4 lg:order-1">
            {NOTES.map((note) => (
              <PinnedNote key={note.text} note={note} />
            ))}
            <li className="text-center">
              <SampleTag className="bg-card" />
            </li>
          </ul>
          <div className="order-1 lg:order-2">
            <h2 className={TYPE.h2}>Say it on the wall.</h2>
            <p className={cn(TYPE.lead, f.muted, "mt-5 max-w-[30em]")}>
              Confessions are anonymous to everyone on campus. Your name and username stay off the
              post, and the app only keeps who wrote it so it can act on reports. Tag someone or
              leave a number, and it's held back.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
