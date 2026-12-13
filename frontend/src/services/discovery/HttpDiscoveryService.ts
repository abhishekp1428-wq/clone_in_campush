import { isIntentId } from "@/lib/intent";
import { describeSignal } from "@/lib/sharedContext";
import { ApiError, api, isApiError } from "@/services/api";
import type { components } from "@/services/api/schema.gen";
import { isFiniteNumber, isOneOf, isRecord } from "@/lib/parse";
import type {
  DiscoveryPreferences,
  DiscoveryProfile,
  PickCost,
  PickMissing,
  PickState,
  PickStatus,
  ProfileId,
  SetMeUpPick,
} from "@/types";
import type {
  BlockedProfile,
  DiscoveryCard,
  DiscoveryService,
  FeedPage,
  ReportReason,
} from "./DiscoveryService";
import { profileCache } from "./profileCache";

type Schemas = components["schemas"];
type CardDto = Schemas["DiscoveryCard"];
type ProfileDto = Schemas["PublicProfileResponse"];
type PreferencesDto = Schemas["DiscoveryPreferences"];

const FEED_PAGE = 10;

function toProfile(dto: ProfileDto): DiscoveryProfile {
  return {
    id: dto.id,
    name: dto.name,
    username: dto.username,
    age: dto.age,
    college: dto.college.name,
    city: dto.city,
    campusLocation: dto.campusLocation,
    bio: dto.bio,
    prompts: dto.prompts.map((prompt) => ({ q: prompt.question, a: prompt.answer })),
    photos: dto.photos.map((photo) => photo.url),
    thumbnails: dto.photos.map((photo) => photo.thumbnailUrl),
    interests: dto.interests,
    vibes: dto.vibes,
    campusRhythm: dto.campusRhythm,
    intention: isIntentId(dto.intention) ? dto.intention : "custom",
    customIntention: dto.customIntention,
    firstHangout: dto.firstHangout,
    verified: dto.verified,
  };
}

/** The server's card; its signals keep the server's order and gain their words here. */
export function toCard(dto: CardDto): DiscoveryCard {
  const profile = toProfile(dto.profile);
  profileCache.remember(profile);
  return {
    profile,
    signals: dto.signals.flatMap((signal) => describeSignal(signal.kind, signal.values) ?? []),
  };
}

function toPreferences(dto: PreferencesDto): DiscoveryPreferences {
  const filters = dto.filters ?? {};
  return {
    genderPref: dto.genderPref ?? "everyone",
    filters: {
      years: filters.years ?? [],
      programs: filters.programs ?? [],
      intentions: (filters.intentions ?? []).filter(isIntentId),
      interests: filters.interests ?? [],
      vibes: filters.vibes ?? [],
      rhythms: filters.rhythms ?? [],
    },
  };
}

const PICK_STATUSES: readonly PickStatus[] = ["ready", "used", "incomplete", "none"];
const PICK_MISSING: readonly PickMissing[] = ["photos", "bio", "prompts"];
const PICK_COSTS: readonly PickCost[] = ["free", "swap"];

function badPick(): never {
  throw new ApiError({
    kind: "http",
    status: 200,
    code: "bad_response",
    title: "The server's answer wasn't what we expected.",
  });
}

const toCount = (value: unknown): number | null => {
  if (value === null) return null;
  return isFiniteNumber(value) && Number.isInteger(value) && value >= 0 ? value : badPick();
};

function toPick(dto: unknown): SetMeUpPick {
  if (!isRecord(dto) || !isRecord(dto.card)) return badPick();
  const { counts, cost, liked } = dto;
  if (!Array.isArray(counts) || counts.length !== 3) return badPick();
  if (!isOneOf(cost, PICK_COSTS) || typeof liked !== "boolean") return badPick();
  if (!isRecord(dto.card.profile) || !Array.isArray(dto.card.signals)) return badPick();
  // Everything else is checked before the card is built: toCard writes the
  // profile into the cache, and a bad body must leave no trace there.
  const parsed: SetMeUpPick["counts"] = [toCount(counts[0]), toCount(counts[1]), toCount(counts[2])];
  let card: DiscoveryCard;
  try {
    card = toCard(dto.card as CardDto);
  } catch {
    return badPick();
  }
  return { card, counts: parsed, cost, liked };
}

/** The pick state; a body that isn't one is an error, never a guess. */
export function toPickState(dto: unknown): PickState {
  if (!isRecord(dto)) return badPick();
  const { status, nextAt, missing } = dto;
  if (!isOneOf(status, PICK_STATUSES) || typeof nextAt !== "string") return badPick();
  const at = Date.parse(nextAt);
  if (Number.isNaN(at)) return badPick();
  if (missing !== undefined && missing !== null && !Array.isArray(missing)) return badPick();
  const items: unknown[] = missing ?? [];
  if (!items.every((item): item is PickMissing => isOneOf(item, PICK_MISSING))) return badPick();
  // No pick is a real answer: "ready" has yet to make one, and "used" has none
  // to show when the student turned that person away (blocked or reported).
  const hasPick = dto.pick !== undefined && dto.pick !== null;
  return {
    status,
    pick: hasPick ? toPick(dto.pick) : null,
    nextAt: at,
    missing: items as PickMissing[],
  };
}

export class HttpDiscoveryService implements DiscoveryService {
  async feed(cursor: string | null, signal?: AbortSignal): Promise<FeedPage> {
    const query = new URLSearchParams({ limit: String(FEED_PAGE) });
    if (cursor) query.set("cursor", cursor);
    const page = await api.get<Schemas["DiscoveryFeed"]>(`/v1/discovery/feed?${query}`, { signal });
    return {
      cards: page.items.map(toCard),
      nextCursor: page.nextCursor,
      emptyReason: page.emptyReason ?? null,
    };
  }

  async count(preferences: DiscoveryPreferences, signal?: AbortSignal): Promise<number> {
    const query = new URLSearchParams({ genderPref: preferences.genderPref });
    for (const [group, values] of Object.entries(preferences.filters)) {
      for (const value of values) query.append(group, value);
    }
    const result = await api.get<Schemas["DiscoveryCount"]>(`/v1/discovery/count?${query}`, {
      signal,
    });
    return result.count;
  }

  async profile(id: ProfileId): Promise<{ card: DiscoveryCard; actionable: boolean }> {
    const view = await api.get<Schemas["ProfileView"]>(`/v1/discovery/profiles/${id}`);
    return { card: toCard(view.card), actionable: view.actionable };
  }

  async pass(id: ProfileId): Promise<void> {
    // Passing twice is harmless on the server, so a lost response can be retried.
    await api.post<undefined>("/v1/discovery/passes", { profileId: id }, {
      idempotencyKey: crypto.randomUUID(),
      retries: 2,
    });
  }

  async seeAgain(id: ProfileId): Promise<void> {
    // Asking twice is harmless on the server, so a lost response can be retried.
    await api.post<undefined>(
      "/v1/discovery/see-again",
      { profileId: id },
      { idempotencyKey: crypto.randomUUID(), retries: 2 },
    );
  }

  async undoPass(): Promise<DiscoveryCard | null> {
    try {
      return toCard(await api.delete<CardDto>("/v1/discovery/passes/last"));
    } catch (error) {
      if (isApiError(error) && error.code === "nothing_to_undo") return null;
      throw error;
    }
  }

  async getPreferences(): Promise<DiscoveryPreferences> {
    return toPreferences(await api.get<PreferencesDto>("/v1/me/discovery-preferences"));
  }

  async savePreferences(preferences: DiscoveryPreferences): Promise<DiscoveryPreferences> {
    return toPreferences(
      await api.put<PreferencesDto>("/v1/me/discovery-preferences", preferences),
    );
  }

  async likesReceived(): Promise<{ cards: DiscoveryCard[]; hidden: number }> {
    const dto = await api.get<Schemas["LikesReceived"]>("/v1/likes/received");
    return { cards: dto.items.map(toCard), hidden: dto.hidden ?? 0 };
  }

  async pickState(signal?: AbortSignal): Promise<PickState> {
    return toPickState(await api.get<unknown>("/v1/discovery/pick", { signal }));
  }

  async makePick(key: string): Promise<PickState> {
    // The key makes a retried tap the same pick, so the client may resend it.
    return toPickState(
      await api.post<unknown>("/v1/discovery/pick", undefined, { idempotencyKey: key, retries: 2 }),
    );
  }

  async block(id: ProfileId): Promise<void> {
    await api.post<undefined>("/v1/blocks", { profileId: id }, {
      idempotencyKey: crypto.randomUUID(),
      retries: 2,
    });
  }

  async unblock(id: ProfileId): Promise<void> {
    await api.delete<undefined>(`/v1/blocks/${id}`, {
      idempotencyKey: crypto.randomUUID(),
      retries: 2,
    });
  }

  async blocked(): Promise<BlockedProfile[]> {
    const list = await api.get<Schemas["BlockedList"]>("/v1/blocks");
    return list.items.map((item) => ({
      id: item.profileId,
      name: item.name,
      username: item.username,
      photo: item.photoUrl ?? undefined,
    }));
  }

  async report(id: ProfileId, reason: ReportReason, detail: string): Promise<void> {
    await api.post<undefined>("/v1/reports", {
      subjectType: "profile",
      subjectId: id,
      reason,
      detail: detail.trim(),
    });
  }
}
