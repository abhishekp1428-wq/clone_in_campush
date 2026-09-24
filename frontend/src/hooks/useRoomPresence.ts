import { useEffect } from "react";
import { useApp } from "@/state/useApp";
import type { DuoId, DuoRoomId } from "@/types";

/**
 * Marks the viewer as being in a room while the screen is open. A live partner
 * joins them a moment later; leaving takes both out again.
 */
export function useRoomPresence(duoId: DuoId, room: DuoRoomId | null): void {
  const { enterRoom, leaveRoom } = useApp();
  useEffect(() => {
    if (!room) return;
    enterRoom(duoId, room);
    return () => leaveRoom(duoId, room);
  }, [duoId, room, enterRoom, leaveRoom]);
}
