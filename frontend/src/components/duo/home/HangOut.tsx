import type { CSSProperties, ReactNode } from "react";
import { ROOMS } from "@/config/rooms";
import { useNarrowerThanText } from "@/hooks/useNarrowerThanText";
import { roomInvite, type RoomInvite } from "@/lib/duo";
import { movieById } from "@/lib/media";
import { firstName } from "@/lib/campus";
import { cn } from "@/lib/utils";
import type { Duo, DuoPresence, DuoRoomId } from "@/types";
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

/** The rooms you can listen or watch in together, and so invite them into. */
type SharedRoom = "music" | "movie";

interface HangOutProps {
  duo: Duo;
  /** Plan a hangout opens once the two of you have done something together. */
  open: boolean;
  /** The plan you saved, in a few words, if there is one. */
  plan: string | null;
  partnerName: string;
  /** Where they are: in a room already, there's nobody to invite. */
  presence: DuoPresence;
  now: number;
  onOpen: (room: DuoRoomId, from: HTMLElement | null) => void;
  onInvite: (room: SharedRoom) => void;
}

/**
 * Hang out: music, a film, and a plan, each drawn as the thing it is. Music and
 * Movie offer to invite them in, unless they're in there already. The drawings
 * are pictures, sized in px with their 92px box, and so are the words written
 * on them: at a phone's 200% text the names under them grow, and the drawings
 * stay out of their way. With that
 * little room (under 15rem of text as drawn, which Android's text size grows)
 * the three sit two across, so no name splits.
 */
export function HangOut({ duo, open, plan, partnerName, presence, now, onOpen, onInvite }: HangOutProps) {
  const music = roomInvite(duo, "music", presence, now);
  const movie = roomInvite(duo, "movie", presence, now);
  const here = `${partnerName}'s here now`;
  const { ref, narrow, textScale } = useNarrowerThanText<HTMLDivElement>(15);
  const invite = (room: SharedRoom, state: RoomInvite) => (
    <Invite room={room} state={state} partnerName={partnerName} onInvite={onInvite} />
  );
  return (
    <section>
      <SectionHead title="Hang out" />
      <div
        ref={ref}
        data-narrow={narrow || undefined}
        className="group/hangout mx-4"
        // The words written on the drawings are part of the pictures: Android's
        // text size would grow them out of their 92px boxes ("ADMIT 2" cut off,
        // "chai / or"), so they're written that much smaller and drawn their size.
        style={{ "--unzoom": 1 / textScale } as CSSProperties}
      >
        <div className="grid grid-cols-3 gap-3 group-data-[narrow]/hangout:grid-cols-2">
          <Thing
            title="Music"
            line={music === "here" ? here : musicLine(duo)}
            live={music === "here"}
            onOpen={(from) => onOpen("music", from)}
            invite={invite("music", music)}
          >
            {/* On a narrow phone the record slides further into its sleeve rather than into Movie. */}
            <span
              className="absolute left-[min(34px,calc(100%-64px))] top-[12px] z-[1] block h-[64px] w-[64px] rounded-full soft-shadow"
              style={{ background: `radial-gradient(circle, ${VINYL})` }}
            >
              <span className="absolute inset-0 rounded-full ring-1 ring-inset ring-border" />
            </span>
            <span className="absolute left-0 top-[8px] block h-[74px] w-[74px] overflow-hidden rounded-[3px] room-music soft-shadow">
              <span className="absolute inset-x-[10px] bottom-[10px] block h-[3px] rounded-[2px] bg-gold" />
            </span>
          </Thing>

          <Thing
            title="Movie"
            line={movie === "here" ? here : movieLine(duo)}
            live={movie === "here"}
            onOpen={(from) => onOpen("movie", from)}
            invite={invite("movie", movie)}
          >
            <span className="stub absolute left-0 top-[14px] flex h-[66px] w-full -rotate-3 flex-col items-center justify-center bg-paper text-ink [--notch-y:50%]">
              <span className="whitespace-nowrap font-shout text-[length:calc(19px*var(--unzoom,1))] leading-none">ADMIT 2</span>
              <span className="mt-[6px] whitespace-nowrap border-t-[1.5px] border-dashed border-border pt-[3px] text-[length:calc(12px*var(--unzoom,1))] font-semibold text-muted-foreground">
                pick a film
              </span>
            </span>
          </Thing>

          <Thing
            title="Plan a hangout"
            line={open ? (plan ? "Your plan is set" : "See where you meet") : "Opens once you've done something together"}
            onOpen={open ? (from) => onOpen("hangout", from) : null}
          >
            <span className="absolute left-[4px] top-[6px] block h-[80px] w-[88%] rotate-[2.5deg] bg-plum soft-shadow [clip-path:polygon(0_0,78%_0,100%_24%,100%_100%,0_100%)]">
              <span className="absolute right-0 top-0 block h-[24%] w-[22%] bg-ink/15" />
              {/* Nothing is written on the note until there's something to plan. */}
              {/* Shrikhand at its 19.2px floor fits from a 320px phone up; on a narrower
                  column (under 84px) "walk?" wouldn't, so the note is written in Anek there. */}
              {open && (
                <span className="absolute left-[10px] right-[22px] top-[12px] font-display text-[length:calc(19.2px*var(--unzoom,1))] leading-[1.05] text-ink [overflow-wrap:normal] @max-[84px]:font-title @max-[84px]:text-[length:calc(15px*var(--unzoom,1))]">
                  chai or a walk?
                </span>
              )}
            </span>
          </Thing>
        </div>
      </div>
      {plan && (
        <p className="mx-5 mt-4 text-[0.9375rem] leading-[1.42] text-muted-foreground">
          Your plan with {partnerName}: <span className="font-semibold text-gold-ink">{plan}</span>
        </p>
      )}
    </section>
  );
}

/**
 * Under a room: "Invite Kavya", or that your invitation is out. Nothing when
 * they're already in there, or have invited you there (Your move has Join).
 */
function Invite({
  room,
  state,
  partnerName,
  onInvite,
}: {
  room: SharedRoom;
  state: RoomInvite;
  partnerName: string;
  onInvite: (room: SharedRoom) => void;
}) {
  const line = "flex min-h-11 items-center text-left text-[0.8125rem] leading-[1.25] [overflow-wrap:anywhere]";
  if (state === "sent") return <p className={cn(line, "font-semibold text-muted-foreground")}>Invited</p>;
  if (state !== "open") return null;
  return (
    <button
      type="button"
      onClick={() => onInvite(room)}
      aria-label={`Invite ${partnerName} to the ${ROOMS[room].title}`}
      className={cn(line, "font-bold text-primary-ink")}
    >
      {/* Their first name: the tile is a third of the screen wide. The label says it in full. */}
      Invite {firstName(partnerName)}
    </button>
  );
}

/**
 * One thing to do together: a drawing, its name, and how it stands (in mor
 * while they're in it). Closed things aren't buttons. Under it, maybe a way to
 * invite them.
 */
function Thing({
  title,
  line,
  live = false,
  onOpen,
  invite,
  children,
}: {
  title: string;
  line: string;
  live?: boolean;
  onOpen: ((from: HTMLElement) => void) | null;
  invite?: ReactNode;
  children: ReactNode;
}) {
  const body = (
    <>
      <span className="@container relative block h-[92px]" aria-hidden>
        {children}
      </span>
      <span className="mt-[9px] block font-title text-[0.906rem] leading-[1.2]">{title}</span>
      <span className={cn("block text-[0.8125rem] leading-[1.3]", live ? "font-semibold text-success" : "text-muted-foreground")}>
        {line}
      </span>
    </>
  );
  // Top-aligned: a cell stretched by the grid would centre its contents and drop the label.
  return (
    <div className="min-w-0 self-start">
      {onOpen ? (
        <button type="button" onClick={(event) => onOpen(event.currentTarget)} className="block w-full min-w-0 text-left">
          {body}
        </button>
      ) : (
        body
      )}
      {invite}
    </div>
  );
}
