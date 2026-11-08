import { api } from "@/services/api";
import type { components } from "@/services/api/schema.gen";
import type { ServerSettings, SettingsService } from "./SettingsService";

type Schemas = components["schemas"];

function fromDto(dto: Schemas["SettingsOut"]): ServerSettings {
  return {
    readReceipts: dto.readReceipts,
    notifications: {
      matches: dto.notifyNewMatches,
      messages: dto.notifyMessages,
      likes: dto.notifyLikes,
      suggestions: dto.notifyNewPeople,
    },
  };
}

export class HttpSettingsService implements SettingsService {
  async get(): Promise<ServerSettings> {
    return fromDto(await api.get<Schemas["SettingsOut"]>("/v1/me/settings"));
  }

  async update(changes: Partial<ServerSettings>): Promise<ServerSettings> {
    const notify = changes.notifications;
    const body: Schemas["SettingsPatch"] = {
      readReceipts: changes.readReceipts ?? null,
      notifyNewMatches: notify?.matches ?? null,
      notifyMessages: notify?.messages ?? null,
      notifyLikes: notify?.likes ?? null,
      notifyNewPeople: notify?.suggestions ?? null,
    };
    // Setting a value: resending is harmless, so it's safe to retry.
    const dto = await api.patch<Schemas["SettingsOut"]>("/v1/me/settings", body, {
      idempotencyKey: crypto.randomUUID(),
      retries: 2,
    });
    return fromDto(dto);
  }
}
