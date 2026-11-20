import { useEffect } from "react";
import { useApp } from "@/state/useApp";
import type { ActivityKind, DuoId, DuoRoomId } from "@/types";

/**
 * Marks the viewer as being in a room while the screen is open, and in which
 * game there when it's one ("Kavya's in Book Cricket"). A live partner joins
 * them a moment later; leaving takes both out again.
 */
export function useRoomPresence(duoId: DuoId, room: DuoRoomId | null, activity: ActivityKind | null = null): void {
  const { enterRoom, leaveRoom } = useApp();
  useEffect(() => {
    if (!room) return;
    enterRoom(duoId, room, activity);
    return () => leaveRoom(duoId, room);
  }, [duoId, room, activity, enterRoom, leaveRoom]);
}
