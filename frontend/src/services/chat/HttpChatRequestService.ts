import { api } from "@/services/api";
import type { components } from "@/services/api/schema.gen";
import type { ChatRequest, ChatRequestService } from "./ChatService";

type Schemas = components["schemas"];

/**
 * Asking to talk to somebody a Campus game was played with.
 *
 * The game's id is what the server uses to work out who is being asked: the
 * app never names the other person, because a pair the browser could choose
 * would be a way to message anybody at all.
 */
export class HttpChatRequestService implements ChatRequestService {
  async ask(gameId: string, text: string): Promise<void> {
    const body: Schemas["ChatRequestCreate"] = { gameId, text };
    await api.post<Schemas["ChatRequestAnswered"]>("/v1/chat-requests", body);
  }

  async waiting(signal?: AbortSignal): Promise<ChatRequest[]> {
    const dto = await api.get<Schemas["ChatRequestsOut"]>("/v1/chat-requests", { signal });
    return dto.items.map((item) => ({
      id: item.id,
      from: {
        publicId: item.fromPerson.publicId,
        name: item.fromPerson.name,
        photoUrl: item.fromPerson.photoUrl ?? null,
      },
      text: item.text,
      createdAt: Date.parse(item.createdAt),
    }));
  }

  async answer(requestId: string, accept: boolean): Promise<string | null> {
    const body: Schemas["ChatRequestAnswer"] = { accept };
    const dto = await api.post<Schemas["ChatRequestAnswered"]>(
      `/v1/chat-requests/${encodeURIComponent(requestId)}`,
      body,
    );
    return dto.duoId ?? null;
  }
}
