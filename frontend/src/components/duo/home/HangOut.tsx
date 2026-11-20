import type { ReactNode } from "react";
import { movieById } from "@/lib/media";
import type { Duo, DuoRoomId } from "@/types";
import { SectionHead } from "./SectionHead";

/** A record's grooves, from the label out: tokens only, so it sits on the board as the board does. */
const VINYL = [
  "hsl(var(--paper)) 0 2px",
  "hsl(var(--primary)) 2.5px 10px",
  "hsl(var(--canvas)) 10.5px 13px",
  "hsl(var(--popover)) 13.5px 14.5px",
  "hsl(var(--canvas)) 15px 19px",
  "hsl(var(--popover)) 19.5px 20.5px",
  "hsl(var(--canvas)) 21px 25px",
  "hsl(var(--popover)) 25.5px 26.5px",
  "hsl(var(--canvas)) 27px 100%",
].join(", ");

function musicLine(duo: Duo): string {
  if (duo.music.playback.playing) return "Playing now";
  const added = duo.music.queue.filter((item) => item.addedBy !== null).length;
  if (added === 0) return "Nothing queued yet";
  return added === 1 ? "1 song in your queue" : `${added} songs in your queue`;
}

function movieLine(duo: Duo): string {
  if (duo.movie.playback.playing) return "Playing now";
  return (duo.movie.movieId && movieById(duo.movie.movieId)?.title) || "Choose together";
}

interface HangOutProps {
  duo: Duo;
  /** Plan a hangout opens once the two of you have done something together. */
  open: boolean;
  /** The plan you saved, in a few words, if there is one. */
  plan: string | null;
  partnerName: string;
  onOpen: (room: DuoRoomId, from: HTMLElement | null) => void;
}

/** Hang out: music, a film, and a plan, each drawn as the thing it is. */
export function HangOut({ duo, open, plan, partnerName, onOpen }: HangOutProps) {
  return (
    <section>
      <SectionHead title="Hang out" />
      <div className="mx-4 grid grid-cols-3 gap-3">
        <Thing title="Music" line={musicLine(duo)} onOpen={(from) => onOpen("music", from)}>
          {/* On a narrow phone the record slides further into its sleeve rather than into Movie. */}
          <span
            className="absolute left-[min(34px,calc(100%-64px))] top-3 z-[1] block h-16 w-16 rounded-full soft-shadow"
            style={{ background: `radial-gradient(circle, ${VINYL})` }}
          >
            <span className="absolute inset-0 rounded-full ring-1 ring-inset ring-border" />
          </span>
          <span className="absolute left-0 top-2 block h-[74px] w-[74px] overflow-hidden rounded-[3px] room-music soft-shadow">
            <span className="absolute inset-x-2.5 bottom-2.5 block h-[3px] rounded-[2px] bg-gold" />
          </span>
        </Thing>

        <Thing title="Movie" line={movieLine(duo)} onOpen={(from) => onOpen("movie", from)}>
          <span className="stub absolute left-0 top-3.5 flex h-[66px] w-full -rotate-3 flex-col items-center justify-center bg-paper text-ink [--notch-y:50%]">
            <span className="whitespace-nowrap font-shout text-[1.19rem] leading-none">ADMIT 2</span>
            <span className="mt-1.5 whitespace-nowrap border-t-[1.5px] border-dashed border-border pt-[3px] text-[0.75rem] font-semibold text-muted-foreground">
              pick a film
            </span>
          </span>
        </Thing>

        <Thing
          title="Plan a hangout"
          line={open ? (plan ? "Your plan is set" : "See where you meet") : "Opens once you've done something together"}
          onOpen={open ? (from) => onOpen("hangout", from) : null}
        >
          <span className="absolute left-1 top-1.5 block h-20 w-[88%] rotate-[2.5deg] bg-plum soft-shadow [clip-path:polygon(0_0,78%_0,100%_24%,100%_100%,0_100%)]">
            <span className="absolute right-0 top-0 block h-[24%] w-[22%] bg-ink/15" />
            {/* Nothing is written on the note until there's something to plan. */}
            {/* Shrikhand at its 1.2rem floor fits from a 320px phone up; on a narrower
                column (under 84px) "walk?" wouldn't, so the note is written in Anek there. */}
            {open && (
              <span className="absolute left-2.5 right-[22px] top-3 font-display text-[1.2rem] leading-[1.05] text-ink [overflow-wrap:normal] @max-[84px]:font-title @max-[84px]:text-[0.9375rem]">
                chai or a walk?
              </span>
            )}
          </span>
        </Thing>
      </div>
      {plan && (
        <p className="mx-5 mt-4 text-[0.9375rem] leading-[1.42] text-muted-foreground">
          Your plan with {partnerName}: <span className="font-semibold text-gold-ink">{plan}</span>
        </p>
      )}
    </section>
  );
}

/** One thing to do together: a drawing, its name, and how it stands. Closed things aren't buttons. */
function Thing({
  title,
  line,
  onOpen,
  children,
}: {
  title: string;
  line: string;
  onOpen: ((from: HTMLElement) => void) | null;
  children: ReactNode;
}) {
  const body = (
    <>
      <span className="@container relative block h-[92px]" aria-hidden>
        {children}
      </span>
      <span className="mt-[9px] block font-title text-[0.906rem] leading-[1.2]">{title}</span>
      <span className="block text-[0.8125rem] leading-[1.3] text-muted-foreground">{line}</span>
    </>
  );
  // Top-aligned: a button stretched by the grid would centre its contents and drop the label.
  if (!onOpen) return <div className="min-w-0 self-start">{body}</div>;
  return (
    <button
      type="button"
      onClick={(event) => onOpen(event.currentTarget)}
      className="block min-w-0 self-start text-left"
    >
      {body}
    </button>
  );
}
