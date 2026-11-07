import { ROOM_ICONS } from "@/components/duo/icons";
import { ROOMS } from "@/config/rooms";
import { cn } from "@/lib/utils";
import type { DuoRoomId } from "@/types";
import { Reveal } from "../components/Reveal";
import { ANCHOR, CONTAINER, FIELD, SECTION_Y, TYPE } from "../tokens";

interface Poster {
  id: DuoRoomId;
  /** The sheet's paper, and the size it takes on a wide board. */
  sheet: string;
  span: string;
  tilt: string;
}

const POSTERS: readonly Poster[] = [
  { id: "music", sheet: "bg-primary text-ink", span: "lg:col-span-2", tilt: "lg:-rotate-1" },
  { id: "movie", sheet: "bg-[hsl(307_56%_6%)] text-foreground ring-1 ring-foreground/15", span: "", tilt: "lg:rotate-1" },
  { id: "games", sheet: "bg-[hsl(182_64%_24%)] text-foreground", span: "", tilt: "lg:-rotate-[0.6deg]" },
  { id: "questions", sheet: "bg-paper text-ink", span: "", tilt: "lg:rotate-[0.8deg]" },
  { id: "hangout", sheet: "bg-marigold text-ink", span: "lg:col-span-2", tilt: "lg:-rotate-[0.5deg]" },
  { id: "campus", sheet: "bg-[hsl(154_46%_24%)] text-foreground", span: "", tilt: "lg:rotate-1" },
];

function RoomPoster({ poster }: { poster: Poster }) {
  const room = ROOMS[poster.id];
  const Icon = ROOM_ICONS[poster.id];
  return (
    <li
      className={cn(
        "poster-sway w-[76vw] max-w-[20rem] shrink-0 snap-center lg:w-auto lg:max-w-none",
        poster.span,
      )}
    >
      <div
        className={cn(
          "relative flex h-[17.5rem] flex-col justify-between overflow-hidden rounded-[1.1rem] p-5 card-shadow transition-transform duration-300 ease-out sm:p-6 lg:hover:-translate-y-1.5",
          poster.sheet,
          poster.tilt,
        )}
      >
        <Icon className="h-9 w-9" strokeWidth={1.75} aria-hidden />
        <div>
          <h3 className="font-shout text-[2.6rem] uppercase leading-[0.95]">{room.title}</h3>
          <p className="mt-1.5 text-[1.075rem] font-medium leading-snug">{room.description}</p>
        </div>
      </div>
    </li>
  );
}

/** What a match actually gets you: rooms, as posters on the board. */
export function Rooms() {
  const f = FIELD.wine;
  return (
    <section id="duo" aria-labelledby="duo-title" className={cn(f.bg, SECTION_Y, ANCHOR, "overflow-hidden")}>
      <div className={CONTAINER}>
        <div className="max-w-[46rem]">
          <h2 id="duo-title" className={TYPE.h2}>
            A match shouldn't end at “hey”.
          </h2>
          <p className={cn(TYPE.lead, f.muted, "mt-5")}>
            A Duo is the private space you get with every match. Nobody else can see inside. Pick a
            room and there's already something to do, so the first conversation takes care of itself.
          </p>
        </div>
      </div>

      {/* A row your thumb can flick along on a phone; a pinned wall on a wide screen. */}
      <Reveal y={16} className="mt-10 sm:mt-14">
        {/* Focusable, so a keyboard or switch user can scroll it with the arrow keys:
            nothing inside it takes focus. */}
        <ul
          tabIndex={0}
          aria-label="Rooms in a Duo"
          className="no-scrollbar flex snap-x snap-mandatory gap-3.5 overflow-x-auto rounded-sm px-5 pb-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:px-8 lg:mx-auto lg:grid lg:max-w-[84rem] lg:grid-cols-4 lg:gap-5 lg:overflow-visible lg:px-12 lg:pb-0">
          {POSTERS.map((poster) => (
            <RoomPoster key={poster.id} poster={poster} />
          ))}
        </ul>
      </Reveal>

      <div className={CONTAINER}>
        <p className={cn(TYPE.meta, f.muted, "mt-6 max-w-[42rem]")}>
          Music and films inside a Duo are a made-up demo catalogue for now, shared between the two
          of you. Nothing is streamed or licensed.
        </p>
      </div>
    </section>
  );
}
