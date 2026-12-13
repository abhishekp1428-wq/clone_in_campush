import { Loader2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { duoChatPath } from "@/app/routes";
import { Photo } from "@/components/ui/Photo";
import { useToast } from "@/components/ui/use-toast";
import { firstName } from "@/lib/campus";
import { chatRequestService, type ChatRequest } from "@/services";
import { describeError } from "@/services/api";
import type { DuoId } from "@/types";

/**
 * People who played a Campus game with this student and asked to talk.
 *
 * They sit above the conversations because they are the only thing on this
 * screen waiting on an answer. Yes opens the Duo with their message already
 * in it; no says nothing to anybody, which is the point — being turned down
 * is not news the other person is owed.
 */
export function ChatRequests({ onAccepted }: { onAccepted: () => void }) {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [items, setItems] = useState<ChatRequest[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback((signal?: AbortSignal) => {
    chatRequestService
      .waiting(signal)
      .then(setItems)
      // A request list that cannot load is not worth a screenful of error:
      // the conversations below it are what the student came for.
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const answer = async (request: ChatRequest, accept: boolean) => {
    setBusy(request.id);
    try {
      const duoId = await chatRequestService.answer(request.id, accept);
      setItems((current) => current.filter((item) => item.id !== request.id));
      if (accept && duoId) {
        onAccepted();
        navigate(duoChatPath(duoId as DuoId));
      }
    } catch (error) {
      toast({ title: "Couldn't answer that", description: describeError(error) });
    } finally {
      setBusy(null);
    }
  };

  if (items.length === 0) return null;

  return (
    <section className="mt-4" aria-labelledby="chat-requests">
      <h2 id="chat-requests" className="font-shout text-[1.15rem] uppercase leading-none text-marigold">
        Wants to chat
      </h2>
      <ul className="mt-2.5 space-y-2.5">
        {items.map((request) => (
          <li key={request.id} className="rounded-2xl bg-card p-3 ring-1 ring-border">
            <div className="flex items-center gap-3">
              <Photo
                src={request.from.photoUrl ?? undefined}
                alt=""
                loading="lazy"
                frameClassName="h-11 w-11 shrink-0 rounded-full"
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{request.from.name}</span>
                <span className="block text-[0.77rem] text-muted-foreground">
                  You played a Campus game together
                </span>
              </span>
            </div>
            <p className="mt-2.5 wrap-break-word rounded-xl bg-background px-3 py-2 text-sm leading-snug">
              {request.text}
            </p>
            <div className="mt-2.5 flex gap-2">
              <button
                type="button"
                disabled={busy === request.id}
                onClick={() => void answer(request, true)}
                className="flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-full bg-primary text-sm font-semibold text-ink disabled:opacity-60 tap"
              >
                {busy === request.id && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                Chat with {firstName(request.from.name)}
              </button>
              <button
                type="button"
                disabled={busy === request.id}
                onClick={() => void answer(request, false)}
                className="min-h-10 rounded-full px-4 text-sm font-medium text-muted-foreground disabled:opacity-60 tap"
              >
                No thanks
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
