import { motion, useReducedMotion } from "framer-motion";
import { MoreHorizontal, X } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { useNarrowerThanText } from "@/hooks/useNarrowerThanText";
import { MENU_IN } from "@/lib/motion";
import { cn } from "@/lib/utils";
import type { ActivityKind, DuoParticipant, DuoPresence } from "@/types";

/**
 * The round 44px buttons in a game's header. They're icons, so they stay 44px
 * at a phone's large text, leaving the room to the game's name.
 */
export const HEADER_BUTTON =
  "flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-full transition-colors hover:bg-card";

/** The confirm's two answers: side by side while both fit whole, one under the other when not. */
const PILL =
  "inline-flex min-h-11 flex-auto items-center justify-center whitespace-nowrap rounded-full px-4 font-title text-[0.969rem]";

interface GameShellProps {
  title: string;
  /** The game, for whether they're in it too; none for a game this app doesn't know. */
  kind?: ActivityKind;
  partner: DuoParticipant;
  presence: DuoPresence;
  /** The ×: leave the game (it's saved). */
  onClose: () => void;
  /** A game that can be ended early offers "End game" in its ⋯ menu. */
  menu?: { onEnd: () => void };
  /** A few words at the right of the header, where the game stands ("Round 3"). */
  aside?: string;
  children: ReactNode;
}

/**
 * The page every new game is played on: an × to leave, the game's name in the
 * middle (with the mor dot while the other person is in it too), and a ⋯ menu
 * that can end it. The board is the game's own.
 */
export function GameShell({ title, kind, partner, presence, onClose, menu, aside, children }: GameShellProps) {
  const together =
    kind !== undefined && presence.state === "in_activity" && presence.activity === kind && !presence.reconnecting;
  const header = useNarrowerThanText<HTMLElement>(19);
  return (
    <div className="mx-auto flex min-h-app w-full max-w-md flex-col">
      <header
        ref={header.ref}
        data-wide={!header.narrow || undefined}
        className="group/shell relative z-20 px-3.5 pt-[max(0.25rem,env(safe-area-inset-top))]">
        {/* Three columns, the two sides sharing the width: the name stays in the
            middle, and truncates rather than moving. Where the game stands
            ("Round 3") sits at the right while the header has room for it (19rem:
            a 360px phone at normal text), and under the name when it hasn't (a
            narrow phone, or large text, measured as drawn: useNarrowerThanText),
            never squeezed into one letter a line. */}
        <div
          className={cn(
            "grid min-h-[52px] grid-cols-[1fr_minmax(0,max-content)_1fr] items-center gap-x-2.5",
            aside
              ? "[grid-template-areas:'close_title_side'_'close_aside_side'] group-data-[wide]/shell:[grid-template-areas:'close_title_side']"
              : "[grid-template-areas:'close_title_side']",
          )}
        >
          <button
            type="button"
            onClick={onClose}
            aria-label="Leave the game"
            className={cn(HEADER_BUTTON, "justify-self-start ring-1 ring-border [grid-area:close]")}
          >
            <X className="h-[20px] w-[20px]" aria-hidden />
          </button>
          <p
            className={cn(
              "flex min-w-0 items-center justify-center gap-1.5 text-center font-title text-[0.969rem] [grid-area:title]",
              aside && "self-end group-data-[wide]/shell:self-center",
            )}
          >
            {together && <span className="h-2 w-2 shrink-0 rounded-full bg-success" aria-hidden />}
            <span className="truncate">{title}</span>
            {together && <span className="sr-only">{`${partner.name}'s here`}</span>}
          </p>
          {aside && (
            <span className="self-start justify-self-center whitespace-nowrap font-title text-[0.8125rem] leading-[1.25] tabular-nums text-muted-foreground [grid-area:aside] group-data-[wide]/shell:mr-[calc(44px+0.625rem)] group-data-[wide]/shell:self-center group-data-[wide]/shell:justify-self-end group-data-[wide]/shell:[grid-area:side]">
              {aside}
            </span>
          )}
          <div className="justify-self-end [grid-area:side]">
            {menu ? <GameMenu onEnd={menu.onEnd} /> : <span className="block w-[44px]" aria-hidden />}
          </div>
        </div>
      </header>
      <main className="flex flex-1 flex-col pb-[max(1.5rem,env(safe-area-inset-bottom))]">{children}</main>
    </div>
  );
}

/** ⋯ → End game → "End this game? It won't count." Nothing ends until that's answered. */
function GameMenu({ onEnd }: { onEnd: () => void }) {
  const reduce = useReducedMotion();
  const panelId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const close = (refocus: boolean) => {
    setOpen(false);
    setConfirming(false);
    if (refocus) trigger.current?.focus();
  };

  // A tap anywhere else puts it away.
  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!panel.current?.contains(target) && !trigger.current?.contains(target)) {
        setOpen(false);
        setConfirming(false);
      }
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  // Focus follows: the one action, then the safe answer to the question.
  useEffect(() => {
    if (!open) return;
    const buttons = panel.current?.querySelectorAll("button");
    (confirming ? buttons?.[buttons.length - 1] : buttons?.[0])?.focus();
  }, [open, confirming]);

  return (
    <div className="relative shrink-0">
      <button
        ref={trigger}
        type="button"
        onClick={() => (open ? close(false) : setOpen(true))}
        aria-label="Game menu"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        className={HEADER_BUTTON}
      >
        <MoreHorizontal className="h-[20px] w-[20px]" aria-hidden />
      </button>
      {open && (
        <motion.div
          ref={panel}
          id={panelId}
          initial={{ opacity: 0, scale: reduce ? 1 : 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ ...MENU_IN, duration: reduce ? 0 : MENU_IN.duration }}
          style={{ transformOrigin: "top right" }}
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            event.stopPropagation();
            close(true);
          }}
          className="on-paper absolute right-0 top-full z-30 mt-1.5 w-[min(16.5rem,calc(100vw-2rem))] rounded-lg bg-paper p-1.5 text-left card-shadow"
        >
          {confirming ? (
            <div className="p-2">
              <p className="text-[0.9375rem] font-semibold leading-[1.35]">End this game? It won't count.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    close(true);
                    onEnd();
                  }}
                  className={cn(PILL, "bg-primary text-ink")}
                >
                  End game
                </button>
                <button type="button" onClick={() => close(true)} className={cn(PILL, "ring-[1.5px] ring-inset ring-border")}>
                  Keep playing
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className="flex min-h-11 w-full items-center rounded-md px-3 font-title text-[0.969rem] transition-colors hover:bg-muted"
            >
              End game
            </button>
          )}
        </motion.div>
      )}
    </div>
  );
}

/** Four ruled lines, drawn one after another: a fresh sheet being ruled while a game opens. */
const RULED = [100, 86, 94, 70] as const;

/** Loading, as every game says it: plain words in the middle of the board, never a box. */
export function GameLoading({ label }: { label: string }) {
  const reduce = useReducedMotion();
  return (
    <div role="status" className="m-auto flex flex-col items-center px-8 py-10 text-center">
      <div aria-hidden className="mb-[18px] grid w-[200px] gap-3.5">
        {RULED.map((width, i) => (
          <i
            key={i}
            className={cn("block h-0.5 origin-left bg-border", !reduce && "animate-rule")}
            style={{ width: `${width}%`, animationDelay: `${i * 120}ms` }}
          />
        ))}
      </div>
      <p className="text-[0.969rem] text-muted-foreground">{label}</p>
    </div>
  );
}
