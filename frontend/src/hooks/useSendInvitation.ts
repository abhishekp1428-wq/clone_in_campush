import { useCallback, useRef } from "react";
import { useToast } from "@/components/ui/use-toast";
import { invitedTo } from "@/lib/duo";
import { describeError, isApiError } from "@/services/api";
import { useApp } from "@/state/useApp";
import type { ActivityKind, DuoId, DuoRoomId } from "@/types";

/**
 * Invite the other person to a game (from its cover) or a room (from its tile
 * on the Duo home), and say how it went. One at a time: a second tap while one
 * is on its way does nothing, since each one spends a feature use.
 */
export function useSendInvitation(
  duoId: DuoId,
  partnerName: string,
): (room: DuoRoomId, activity: ActivityKind | null) => void {
  const { sendInvitation } = useApp();
  const { toast } = useToast();
  const sending = useRef(false);
  return useCallback(
    (room: DuoRoomId, activity: ActivityKind | null) => {
      if (sending.current) return;
      sending.current = true;
      sendInvitation(duoId, room, activity)
        .then(
          () => toast({ title: `Invited ${partnerName} to ${invitedTo({ room, activity })}` }),
          (error: unknown) => {
            const waiting = isApiError(error) && error.code === "invitation_waiting";
            toast({
              title: waiting ? `${partnerName} already invited you there` : "Couldn't send that invitation",
              description: waiting ? undefined : describeError(error),
            });
          },
        )
        .finally(() => {
          sending.current = false;
        });
    },
    [duoId, partnerName, sendInvitation, toast],
  );
}
