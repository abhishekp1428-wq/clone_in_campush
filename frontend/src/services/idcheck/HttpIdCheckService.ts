import { api } from "@/services/api";
import type { components } from "@/services/api/schema.gen";
import type { IdCardKind, IdCheck, IdCheckService } from "./IdCheckService";

type Schemas = components["schemas"];

function toCheck(dto: Schemas["IdCheckOut"]): IdCheck {
  return {
    status: dto.status,
    kind: dto.kind ?? null,
    reason: dto.reason ?? null,
    message: dto.message ?? null,
    submittedAt: dto.submittedAt ? Date.parse(dto.submittedAt) : null,
    decidedAt: dto.decidedAt ? Date.parse(dto.decidedAt) : null,
  };
}

export class HttpIdCheckService implements IdCheckService {
  async status(signal?: AbortSignal): Promise<IdCheck> {
    return toCheck(await api.get<Schemas["IdCheckOut"]>("/v1/verification/id-card", { signal }));
  }

  async submit(kind: IdCardKind, photo: string, dateOfBirth?: string): Promise<IdCheck> {
    const body: Schemas["IdCardSubmit"] = {
      kind,
      photo,
      dateOfBirth: kind === "library_card" ? (dateOfBirth ?? null) : null,
    };
    return toCheck(await api.post<Schemas["IdCheckOut"]>("/v1/verification/id-card", body));
  }
}
