// Named aliases for the API's JSON shapes. schema.gen.ts is generated from the
// backend's OpenAPI document (`npm run api:types`), so these follow the server.
import type { components } from "./schema.gen";

type Schemas = components["schemas"];

export type SessionUserDto = Schemas["SessionUser"];
export type AuthResultDto = Schemas["AuthResult"];
export type SessionResponseDto = Schemas["SessionResponse"];
export type ChallengeResponseDto = Schemas["ChallengeResponse"];
export type ClientConfigDto = Schemas["ClientConfig"];
