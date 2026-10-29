import { api } from "@/services/api";
import type { components } from "@/services/api/schema.gen";
import type { ConversationSummary, DuoId, Message, MessageReactionEmoji } from "@/types";
import type { ChatService, MessagesPage } from "./ChatService";

type Schemas = components["schemas"];

/** A server message as the app keeps it (seen by the viewer; own ones start as "sent"). */
export function toMessage(dto: Schemas["MessageOut"], partnerReadUpTo: number | null = null): Message {
  const mine = dto.from === "me";
  return {
    id: dto.id,
    clientId: dto.clientMessageId ?? null,
    seq: dto.seq,
    from: dto.from,
    text: dto.text,
    time: Date.parse(dto.createdAt),
    status: mine && partnerReadUpTo !== null && dto.seq <= partnerReadUpTo ? "read" : "sent",
    reactions: dto.reactions.map((reaction) => ({
      emoji: reaction.emoji,
      from: reaction.from,
      at: Date.parse(dto.createdAt),
    })),
    editedAt: dto.editedAt ? Date.parse(dto.editedAt) : null,
    deleted: dto.deleted,
  };
}

/** The server's conversation summary, as the app keeps it. */
export function toConversation(dto: Schemas["ConversationSummary"]): ConversationSummary {
  return {
    lastSeq: dto.lastSeq,
    last: dto.last
      ? { from: dto.last.from, text: dto.last.text, time: Date.parse(dto.last.createdAt) }
      : null,
    unread: dto.unread,
    partnerReadUpTo: dto.partnerReadUpTo ?? null,
    // The matches-list summary doesn't carry these; the open conversation's
    // own page does, and sets them when it loads.
    partnerDeliveredUpTo: 0,
    partnerReadAt: null,
  };
}

const path = (duoId: DuoId) => `/v1/duos/${encodeURIComponent(duoId)}/messages`;

export class HttpChatService implements ChatService {
  async page(
    duoId: DuoId,
    options: { before?: number; after?: number; limit?: number } = {},
  ): Promise<MessagesPage> {
    const query = new URLSearchParams();
    if (options.before !== undefined) query.set("before", String(options.before));
    if (options.after !== undefined) query.set("after", String(options.after));
    if (options.limit !== undefined) query.set("limit", String(options.limit));
    const suffix = query.size > 0 ? `?${query.toString()}` : "";
    const dto = await api.get<Schemas["MessagesPage"]>(`${path(duoId)}${suffix}`);
    return {
      messages: dto.items.map((item) => toMessage(item, dto.partnerReadUpTo)),
      hasOlder: dto.hasOlder,
      partnerReadUpTo: dto.partnerReadUpTo,
      partnerDeliveredUpTo: dto.partnerDeliveredUpTo ?? 0,
      partnerReadAt: dto.partnerReadAt ? Date.parse(dto.partnerReadAt) : null,
    };
  }

  async send(duoId: DuoId, clientId: string, text: string): Promise<Message> {
    const body: Schemas["MessageCreate"] = { clientMessageId: clientId, text };
    // The server replays a message sent with the same client id, so resending is safe.
    const dto = await api.post<Schemas["MessageOut"]>(path(duoId), body, {
      idempotencyKey: clientId,
      retries: 2,
    });
    return toMessage(dto);
  }

  async react(duoId: DuoId, messageId: string, emoji: MessageReactionEmoji | null): Promise<Message> {
    const body: Schemas["ReactionSet"] = { emoji };
    const dto = await api.put<Schemas["MessageOut"]>(
      `${path(duoId)}/${encodeURIComponent(messageId)}/reaction`,
      body,
      { idempotencyKey: crypto.randomUUID(), retries: 1 },
    );
    return toMessage(dto);
  }

  async markRead(duoId: DuoId, upToSeq: number): Promise<number> {
    const body: Schemas["ReadUpTo"] = { upToSeq };
    const dto = await api.post<Schemas["ReadUpTo"]>(`${path(duoId)}/read`, body, {
      idempotencyKey: crypto.randomUUID(),
      retries: 1,
    });
    return dto.upToSeq;
  }

  async edit(duoId: DuoId, messageId: string, text: string): Promise<Message> {
    const body: Schemas["MessageEdit"] = { text };
    const dto = await api.patch<Schemas["MessageOut"]>(
      `${path(duoId)}/${encodeURIComponent(messageId)}`,
      body,
    );
    return toMessage(dto);
  }

  async deleteForEveryone(duoId: DuoId, messageId: string): Promise<Message> {
    const dto = await api.delete<Schemas["MessageOut"]>(
      `${path(duoId)}/${encodeURIComponent(messageId)}`,
    );
    return toMessage(dto);
  }

  async hideForMe(duoId: DuoId, messageId: string): Promise<void> {
    await api.delete<undefined>(`${path(duoId)}/${encodeURIComponent(messageId)}/for-me`);
  }

  async markDelivered(duoId: DuoId, upToSeq: number): Promise<number> {
    const body: Schemas["DeliveredUpTo"] = { upToSeq };
    const dto = await api.post<Schemas["DeliveredUpTo"]>(`${path(duoId)}/delivered`, body, {
      idempotencyKey: crypto.randomUUID(),
      retries: 1,
    });
    return dto.upToSeq;
  }
}
