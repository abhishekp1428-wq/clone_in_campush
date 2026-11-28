import { motion, useReducedMotion } from "framer-motion";
import { X } from "lucide-react";
import { Fragment, type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLift } from "@/components/motion/LiftFrom";
import { ACTIVITIES } from "@/config/activities";
import { useAppBack } from "@/hooks/useAppBack";
import { herePresence, invitedToGame } from "@/lib/duo";
import { PLAYS } from "@/lib/games/catalogue";
import { lastResultLine, playedLine } from "@/lib/games/results";
import { COVER } from "@/lib/motion";
import { cn } from "@/lib/utils";
import type { ActivityKind, Duo, DuoParticipant, DuoPresence } from "@/types";
import { HEADER_BUTTON } from "./GameShell";
import { GAME_MARKS } from "./marks";
import { GAME_TILT } from "./tilt";

/*
 * Arriving from a row, the drawing lifts into the cover (Lift, ~280ms). The
 * words wait until it's nearly down, so it never flies across them: they
 * fade in as it lands. Going back, they go first, then it flies home (COVER).
 */

/** Past this share of the screen, the dock stops following the scroll. */
const DOCK_MAX_SHARE = 0.3;

const PILL =
  "inline-flex min-h-[46px] min-w-0 max-w-full items-center justify-center whitespace-nowrap rounded-full px-5 font-title text-[0.969rem]";

/** "Cricket at the back of a notebook" as a sentence. */
function sentence(line: string): string {
  return /[.?!]$/.test(line) ? line : `${line}.`;
}

/** A rule's words: `{name}` is the other person, `**…**` stands out. */
function ruleWords(rule: string, name: string): ReactNode {
  return rule
    .replaceAll("{name}", name)
    .split("**")
    .map((part, i) => (i % 2 === 1 ? <b key={i} className="font-bold">{part}</b> : <Fragment key={i}>{part}</Fragment>));
}

interface Seat {
  /** Said in bold: where they are. */
  lead: string;
  /** What that means for this game. */
  rest: string;
  /** The mor dot: they're here now. */
  here: boolean;
  /** Free to play this with you now: the one button is "Play with …". */
  together: boolean;
}

/** A live-only game (Swim Team) can't be started now and played later: this is said instead. */
const LIVE_ONLY = "You both need to be here. Invite them over.";

/** Whether they can play this with you now, in the cover's words. */
function seatOf(presence: DuoPresence, name: string, kind: ActivityKind): Seat {
  if (presence.reconnecting) return { lead: "Reconnecting…", rest: "", here: false, together: false };
  const liveOnly = ACTIVITIES[kind].plays === "live";
  switch (presence.state) {
    case "in_activity":
      if (presence.activity === kind) {
        return { lead: `${name}'s here too.`, rest: "You'll play it together.", here: true, together: true };
      }
      if (presence.activity) {
        return { lead: `${name} is in another game.`, rest: "Try again in a bit.", here: true, together: false };
      }
      // Listening, watching, planning: they won't see a game start from in
      // there, but an invitation reaches them.
      if (presence.room && presence.room !== "games") {
        return {
          lead: `${herePresence(presence, name).line}.`,
          rest: liveOnly ? LIVE_ONLY : "Invite them over, or start and they'll play theirs later.",
          here: true,
          together: false,
        };
      }
      return { lead: `${herePresence(presence, name).line}.`, rest: "They'll see you start.", here: true, together: true };
    case "online":
      return { lead: `${name}'s here now.`, rest: "They'll see you start.", here: true, together: true };
    case "away":
      return {
        lead: `${name} stepped away.`,
        rest: liveOnly ? LIVE_ONLY : "Start, and they'll play their turn when they're back.",
        here: false,
        together: false,
      };
    case "offline":
      return {
        lead: `${name} isn't here right now.`,
        rest: liveOnly ? LIVE_ONLY : "Start, and they'll play theirs whenever they're next here.",
        here: false,
        together: false,
      };
  }
}

/** Plays a fade on `el`, if this browser can (none in tests). */
function fade(el: HTMLElement | null, keyframes: Keyframe[], options: KeyframeAnimationOptions): Animation | null {
  if (!el || typeof el.animate !== "function") return null;
  return el.animate(keyframes, options);
}

const settled = (animation: Animation | null): Promise<void> =>
  animation ? animation.finished.then(
    () => undefined,
    () => undefined,
  ) : Promise.resolve();

interface GameCoverProps {
  kind: ActivityKind;
  duo: Duo;
  partner: DuoParticipant;
  presence: DuoPresence;
  /** The app's clock: an invitation run out by then no longer holds Invite off. */
  now: number;
  /** Start (or join) the game. */
  onPlay: () => void;
  /** Send the other person an invitation to it. */
  onInvite: () => void;
  /** The ×. */
  onClose: () => void;
  /** Where the × goes, for screen readers. */
  closeLabel?: string;
}

/**
 * A game's cover: its drawing on the desk, its name, the rules in numbered
 * lines, how long it takes and how it's played, and, in thumb reach, whether
 * they're here and the one way in ("Play with Kavya", or Start and Invite).
 */
export function GameCover({
  kind,
  duo,
  partner,
  presence,
  now,
  onPlay,
  onInvite,
  onClose,
  closeLabel = "Back to your Duo",
}: GameCoverProps) {
  const reduce = useReducedMotion();
  const lift = useLift();
  const info = ACTIVITIES[kind];
  const Mark = GAME_MARKS[kind];

  const mark = useRef<HTMLDivElement | null>(null);
  const desk = useRef<HTMLDivElement>(null);
  const words = useRef<HTMLDivElement>(null);
  const dock = useRef<HTMLDivElement>(null);
  /** The drawing lifted in from a row, so going back sends it home. */
  const lifted = useRef(false);
  const entrance = useRef<(Animation | null)[]>([]);
  const leaving = useRef(false);
  const stayed = useRef(0);
  useEffect(() => () => window.clearTimeout(stayed.current), []);

  // The dock (whether they're here, and the way in) stays in thumb reach while
  // it's small. At large text it can grow to half the screen; past 30% it sits
  // at the end of the page instead, so it never covers the name and rules.
  // Measured by a ResizeObserver, whose first call comes after the page's own
  // layout: reading the height here, as the cover mounts, would force a second
  // style and layout pass right after the Lift starts.
  const [pinned, setPinned] = useState(true);
  useEffect(() => {
    const el = dock.current;
    if (!el) return;
    const measure = () => setPinned(el.offsetHeight <= window.innerHeight * DOCK_MAX_SHARE);
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    if (observer) observer.observe(el);
    else measure();
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  const markRef = useCallback(
    (node: HTMLDivElement | null) => {
      if (!node) return;
      mark.current = node;
      const release = lift.ref(node);
      return () => {
        mark.current = null;
        if (typeof release === "function") release();
      };
    },
    [lift],
  );

  // The lift starts as the drawing mounts (its ref, above). If it's flying,
  // the desk and the words come in behind it, before anything is painted.
  useLayoutEffect(() => {
    if (!lift.flying()) return;
    lifted.current = true;
    const arriving = {
      duration: COVER.wordsInMs,
      delay: COVER.wordsDelayMs,
      easing: COVER.ease,
      fill: "backwards" as const,
    };
    const played = [
      fade(desk.current, [{ opacity: 0 }, { opacity: 1 }], { duration: COVER.deskInMs, easing: COVER.ease }),
      fade(words.current, [{ opacity: 0 }, { opacity: 1 }], arriving),
      fade(dock.current, [{ opacity: 0 }, { opacity: 1 }], arriving),
    ];
    entrance.current = played;
    return () => played.forEach((animation) => animation?.cancel());
  }, [lift]);

  const close = () => {
    if (leaving.current) return;
    if (!lifted.current || reduce) {
      onClose();
      return;
    }
    leaving.current = true;
    // From wherever the words are (still arriving, perhaps) to gone.
    const out = [words.current, dock.current].map((el) => {
      const from = el ? Number(getComputedStyle(el).opacity) : 1;
      return fade(el, [{ opacity: from }, { opacity: 0 }], { duration: COVER.wordsOutMs, easing: "ease-in", fill: "forwards" });
    });
    entrance.current.forEach((animation) => animation?.cancel());
    let deskOut: Animation | null = null;
    void Promise.all(out.map(settled))
      .then(() => {
        deskOut = fade(desk.current, [{ opacity: 1 }, { opacity: 0 }], {
          duration: COVER.deskOutMs,
          easing: "ease-in",
          fill: "forwards",
        });
        return lift.reverse();
      })
      .then(() => {
        onClose();
        // Unmounting clears this. If the cover is still here, back went
        // nowhere: it comes back as it was, and × works again.
        stayed.current = window.setTimeout(() => {
          [...out, deskOut].forEach((animation) => animation?.cancel());
          lift.rest();
          leaving.current = false;
        }, COVER.backGraceMs);
      });
  };

  // Android's Back goes the way the × does: the words fade, then the drawing
  // flies home, then back. Without a lift to reverse (or under reduced
  // motion), it's ordinary history Back. On its way out already, a second
  // Back waits for the first rather than stepping back twice.
  useAppBack(() => {
    if (leaving.current) return true;
    if (!lifted.current || reduce) return false;
    close();
    return true;
  });

  const seat = seatOf(presence, partner.name, kind);
  // Any of yours to this game still waiting, not just the newest you sent (that may be to a room).
  const invited = invitedToGame(duo, kind, now);
  const played = duo.games[kind]?.played ?? 0;
  const last = lastResultLine(kind, duo.games[kind]?.last ?? null, partner.name);
  // A live-only game needs them here: the invitation leads, and Start follows it.
  const inviteFirst = info.plays === "live";
  const startButton = (
    <button
      key="start"
      type="button"
      onClick={onPlay}
      className={cn(
        PILL,
        "min-w-[8rem] flex-auto",
        inviteFirst ? "text-foreground ring-[1.5px] ring-inset ring-border" : "bg-primary text-ink",
      )}
    >
      Start
    </button>
  );
  const inviteButton = (
    <button
      key="invite"
      type="button"
      onClick={onInvite}
      disabled={invited}
      className={cn(
        PILL,
        "min-w-[8rem] flex-auto disabled:opacity-45",
        inviteFirst ? "bg-primary text-ink" : "text-foreground ring-[1.5px] ring-inset ring-border",
      )}
    >
      <span className="truncate">{invited ? "Invited" : `Invite ${partner.name}`}</span>
    </button>
  );

  return (
    <div className="mx-auto flex min-h-app w-full max-w-md flex-col">
      <div className="flex min-h-[52px] items-center px-3.5 pt-[max(0.25rem,env(safe-area-inset-top))]">
        <button type="button" onClick={close} aria-label={closeLabel} className={cn(HEADER_BUTTON, "ring-1 ring-border")}>
          <X className="h-[20px] w-[20px]" aria-hidden />
        </button>
      </div>

      {/* The desk, then the drawing on it: the drawing is what lifts, so it has no crook or fade of its own. */}
      <div className="relative mx-4 mt-1.5 h-[196px]">
        <div
          ref={desk}
          aria-hidden
          className="absolute inset-0 rounded-[10px] bg-[hsl(var(--desk))] card-shadow"
          style={{ rotate: "-1deg" }}
        />
        <div className="absolute inset-0 flex items-center justify-center">
          <motion.div ref={markRef} style={lift.style} className="h-[150px] w-[150px]">
            <span
              className="block h-full w-full overflow-hidden rounded-md soft-shadow"
              style={{ rotate: `${GAME_TILT[kind]}deg` }}
            >
              <Mark className="block h-full w-full" />
            </span>
          </motion.div>
        </div>
      </div>

      <div ref={words} className="flex-1 pb-7">
        {/* Grows with large text, but stops at 52px, where "Scissors" still fits a 320px phone whole. */}
        <h1 className="mx-5 mt-[26px] font-display text-[min(2.55rem,52px)] leading-none">{info.title}</h1>
        <p className="mx-5 mt-2 text-[1.031rem] leading-[1.4] text-muted-foreground">{sentence(info.tagline)}</p>
        <ol
          role="list"
          aria-label="How to play"
          className="mx-5 mt-5 grid list-none gap-3.5 p-0 [counter-reset:rule]"
        >
          {info.rules.map((rule) => (
            <li
              key={rule}
              className="grid grid-cols-[26px_minmax(0,1fr)] gap-2 text-[0.969rem] leading-[1.4] [counter-increment:rule] before:font-shout before:text-[1.35rem] before:leading-[1.05] before:text-gold-ink before:content-[counter(rule)]"
            >
              <span>{ruleWords(rule, partner.name)}</span>
            </li>
          ))}
        </ol>
        <p className="mx-5 mt-[18px] text-[0.875rem] text-muted-foreground">
          About {info.length.replace(" ", "\u00a0")} · {PLAYS[info.plays]}
        </p>
        {played > 0 && (
          <p className="mx-5 mt-1 text-[0.875rem] text-muted-foreground">
            {last ? `${playedLine(played)} · ${last}` : playedLine(played)}
          </p>
        )}
      </div>

      <div
        ref={dock}
        className={cn(
          "z-10 border-t border-border px-4 pb-[max(18px,env(safe-area-inset-bottom))] pt-3.5 duo-atmosphere",
          pinned ? "sticky bottom-0" : "relative",
        )}
      >
        <p className="mx-1 mb-2.5 flex items-baseline gap-2 text-[0.875rem] leading-[1.4] text-muted-foreground" aria-live="polite">
          <span
            aria-hidden
            className={cn("h-2 w-2 shrink-0 translate-y-[-1px] rounded-full", seat.here ? "bg-success" : "bg-muted-foreground")}
          />
          <span>
            <b className="font-semibold text-foreground">{seat.lead}</b>
            {seat.rest && (
              <>
                {" "}
                <span>{seat.rest}</span>
              </>
            )}
          </span>
        </p>
        {seat.together ? (
          <button type="button" onClick={onPlay} className={cn(PILL, "w-full bg-primary text-ink")}>
            <span className="truncate">Play with {partner.name}</span>
          </button>
        ) : (
          // Side by side while both fit; a long name puts the second on its own line.
          <div className="flex flex-wrap gap-2.5">
            {inviteFirst ? [inviteButton, startButton] : [startButton, inviteButton]}
          </div>
        )}
      </div>
    </div>
  );
}
