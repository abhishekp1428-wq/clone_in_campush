/*
 * What the Duo's game screens share besides their parts (gameParts.tsx):
 * leaving, a tap that sends once, holding on to a sealed answer, and the
 * arrow keys of a radio group.
 */
import { type KeyboardEvent, useCallback, useEffect, useRef } from "react";
import { useApp } from "@/state/useApp";
import type { ConversationStarter, DuoId } from "@/types";

/**
 * Talk about it: the chat opens with the game's conversation starter in the
 * draft when it has one (as Name Place Animal Thing's "Talk about …" does), or
 * simply opens.
 */
export function useTalk(duoId: DuoId, onTalk: () => void): (starter: ConversationStarter | null) => void {
  const { setStarter } = useApp();
  return useCallback(
    (starter: ConversationStarter | null) => {
      if (starter) setStarter(duoId, starter);
      onTalk();
    },
    [duoId, onTalk, setStarter],
  );
}

/** End game from the menu: the game ends on the server, then the screen closes (it stays if ending failed). */
export function useLeave(end: () => Promise<unknown>, onClose: () => void): () => Promise<void> {
  return useCallback(async () => {
    if (await end()) onClose();
  }, [end, onClose]);
}

/**
 * Runs a call from a tap, one at a time: a second tap before the screen
 * redraws (when `busy` hasn't reached it yet) sends nothing.
 */
export function useOneAtATime(): (call: () => Promise<unknown>) => Promise<void> {
  const sending = useRef(false);
  return useCallback(async (call: () => Promise<unknown>) => {
    if (sending.current) return;
    sending.current = true;
    try {
      await call();
    } finally {
      sending.current = false;
    }
  }, []);
}

/**
 * Coming back to an answer that's still sealed: it is held as the one being
 * waited on, so its reveal still plays once the other answer arrives.
 */
export function useHoldSealed<K>(sealed: K | null, awaiting: K | null, shown: K | null, hold: (key: K) => void): void {
  useEffect(() => {
    if (sealed !== null && awaiting === null && shown === null) hold(sealed);
  }, [sealed, awaiting, shown, hold]);
}

const RADIO_STEPS: Readonly<Record<string, number>> = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };

/**
 * The arrow keys in a radio group of `values`: they move the pick, wrapping
 * round, and focus follows it, so only the checked one (or the first) needs to
 * be a tab stop. Other keys pass through.
 */
export function moveRadio<T>(
  event: KeyboardEvent<HTMLElement>,
  values: readonly T[],
  picked: T | null,
  onPick: (value: T) => void,
): void {
  const step = RADIO_STEPS[event.key];
  if (step === undefined) return;
  event.preventDefault();
  const at = picked === null ? -1 : values.indexOf(picked);
  const to = at < 0 ? 0 : (at + step + values.length) % values.length;
  const next = values[to];
  if (next === undefined) return;
  onPick(next);
  event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')[to]?.focus();
}
