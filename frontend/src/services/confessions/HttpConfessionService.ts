/**
 * The campus confessions wall on the server.
 *
 * The wall is shared by a whole college, so it cannot live on the device: a
 * confession posted here has to be the same one everyone else sees, the loves
 * have to count everybody's, and a report has to reach moderation rather than
 * just hiding the post locally.
 *
 * The author is never sent back. The server keeps who wrote what so it can
 * answer "mine" and accept a delete, but no response carries an id, a name or
 * a handle: the wall shows an alias and a time, and nothing else.
 */
import { api } from "@/services/api";
import type { components } from "@/services/api/schema.gen";
import type { Confession } from "@/types";
import type { ConfessionReportReason, ConfessionService, ConfessionSort } from "./ConfessionService";

type Schemas = components["schemas"];

/**
 * The wall's reasons, in the vocabulary the moderation queue uses. "spam" is
 * the same thing the rest of the app calls `fake_or_spam`.
 */
const REPORT_REASONS: Record<ConfessionReportReason, Schemas["ConfessionReportIn"]["reason"]> = {
  names_someone: "names_someone",
  harassment: "harassment",
  spam: "fake_or_spam",
  other: "other",
};

function toConfession(dto: Schemas["ConfessionOut"]): Confession {
  return {
    id: dto.id,
    username: dto.username,
    text: dto.text,
    createdAt: Date.parse(dto.createdAt),
    loves: dto.loves,
    lovedByMe: dto.lovedByMe,
    mine: dto.mine,
  };
}

export class HttpConfessionService implements ConfessionService {
  async list(sort: ConfessionSort = "latest", signal?: AbortSignal): Promise<Confession[]> {
    // The order is the server's: sorting one page by loves on the device would
    // only rank the handful of posts that page happened to contain.
    const dto = await api.get<Schemas["ConfessionOut"][]>(
      `/v1/confessions?sort=${encodeURIComponent(sort)}`,
      { signal },
    );
    return dto.map(toConfession);
  }

  async post(text: string): Promise<Confession> {
    const body: Schemas["ConfessionCreateIn"] = { text };
    // Not retried: a repeat would put the same confession on the wall twice,
    // and there is no idempotency key for this endpoint.
    const dto = await api.post<Schemas["ConfessionOut"]>("/v1/confessions", body);
    return toConfession(dto);
  }

  async toggleLove(id: string): Promise<void> {
    await api.post<Schemas["LoveResponse"]>(`/v1/confessions/${encodeURIComponent(id)}/love`);
  }

  async remove(id: string): Promise<void> {
    await api.delete<undefined>(`/v1/confessions/${encodeURIComponent(id)}`);
  }

  async report(id: string, reason: ConfessionReportReason): Promise<void> {
    const body: Schemas["ConfessionReportIn"] = { reason: REPORT_REASONS[reason], detail: null };
    await api.post<undefined>(`/v1/confessions/${encodeURIComponent(id)}/report`, body);
  }
}
