import { Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import type { Message } from "@/types";

interface MessageActionsSheetProps {
  message: Message | null;
  /** The server would still take new words for it (`editOpen`); Edit is only offered then. */
  editable: boolean;
  onClose: () => void;
  onEdit: (message: Message) => void;
  onDeleteForEveryone: (message: Message) => void;
  onDeleteForMe: (message: Message) => void;
}

/**
 * Long press on a message. The viewer's own message can be edited (while the
 * plan still allows it) or taken back; anything can be hidden for them alone.
 *
 * Deleting asks a second time, because the two deletes do very different
 * things and the words are the only thing telling them apart.
 */
export function MessageActionsSheet({
  message,
  editable,
  onClose,
  onEdit,
  onDeleteForEveryone,
  onDeleteForMe,
}: MessageActionsSheetProps) {
  const [confirming, setConfirming] = useState(false);
  const mine = message?.from === "me";

  const close = () => {
    setConfirming(false);
    onClose();
  };

  return (
    <BottomSheet
      open={message !== null}
      onClose={close}
      title={confirming ? "Delete this message?" : mine ? "Your message" : "This message"}
    >
      {message && !confirming && (
        <ul className="space-y-2">
          {mine && editable && (
            <li>
              <button
                type="button"
                onClick={() => {
                  onEdit(message);
                  close();
                }}
                className="flex min-h-12 w-full items-center gap-3 rounded-2xl bg-card px-4 text-left text-sm font-medium ring-1 ring-border transition-colors hover:bg-muted"
              >
                <Pencil className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                Edit
              </button>
            </li>
          )}
          <li>
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className="flex min-h-12 w-full items-center gap-3 rounded-2xl bg-card px-4 text-left text-sm font-medium text-destructive ring-1 ring-border transition-colors hover:bg-muted"
            >
              <Trash2 className="h-4 w-4 shrink-0" aria-hidden />
              Delete
            </button>
          </li>
        </ul>
      )}

      {message && confirming && (
        <>
          <p className="text-sm text-muted-foreground">
            {mine
              ? "Deleting for everyone takes the words back from both of you. They'll still see that a message was deleted."
              : "This only hides it for you. They keep their copy."}
          </p>
          <div className="mt-4 space-y-2">
            {mine && (
              <button
                type="button"
                onClick={() => {
                  onDeleteForEveryone(message);
                  close();
                }}
                className="min-h-12 w-full rounded-full bg-destructive text-sm font-semibold text-white tap"
              >
                Delete for everyone
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onDeleteForMe(message);
                close();
              }}
              className="min-h-12 w-full rounded-full bg-card text-sm font-semibold ring-1 ring-border transition-colors hover:bg-muted tap"
            >
              Delete for me
            </button>
            <button
              type="button"
              onClick={close}
              className="min-h-12 w-full rounded-full text-sm font-semibold text-muted-foreground tap"
            >
              Cancel
            </button>
          </div>
        </>
      )}
    </BottomSheet>
  );
}
