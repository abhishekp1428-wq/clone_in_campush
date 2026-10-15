import { api } from "@/services/api";
import type { components } from "@/services/api/schema.gen";
import type { ServerSettings, SettingsService } from "./SettingsService";

type Schemas = components["schemas"];

export class HttpSettingsService implements SettingsService {
  async get(): Promise<ServerSettings> {
    try {
      const dto = await api.get<Schemas["SettingsOut"]>("/v1/me/settings");
      return { readReceipts: dto.readReceipts };
    } catch {
      return { readReceipts: true };
    }
  }

  async update(changes: Partial<ServerSettings>): Promise<ServerSettings> {
    const body: Schemas["SettingsPatch"] = { readReceipts: changes.readReceipts ?? null };
    // Setting a value: resending is harmless, so it's safe to retry.
    const dto = await api.patch<Schemas["SettingsOut"]>("/v1/me/settings", body, {
      idempotencyKey: crypto.randomUUID(),
      retries: 2,
    });
    return { readReceipts: dto.readReceipts };
  }
}
