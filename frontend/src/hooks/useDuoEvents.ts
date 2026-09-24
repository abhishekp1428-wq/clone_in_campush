import { useEffect } from "react";
import { duoSync } from "@/services";
import type { DuoEvent, DuoId } from "@/types";
import { useStableCallback } from "./useStableCallback";

/** Calls `listener` for every event in this Duo (the viewer's and the partner's). */
export function useDuoEvents(duoId: DuoId, listener: (event: DuoEvent) => void): void {
  const stable = useStableCallback(listener);
  useEffect(() => duoSync.subscribe(duoId, stable), [duoId, stable]);
}
