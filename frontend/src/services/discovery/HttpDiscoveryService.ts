import { isIntentId } from "@/lib/intent";
import { describeSignal, deriveSharedSignals } from "@/lib/sharedContext";
import { api, isApiError } from "@/services/api";
import type { components } from "@/services/api/schema.gen";
import type { DiscoveryPreferences, DiscoveryProfile, ProfileId } from "@/types";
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
    program: dto.program,
    year: dto.year,
    college: dto.college.name,
    city: dto.city,
    campusLocation: dto.campusLocation,
    bio: dto.bio,
    prompts: dto.prompts.map((prompt) => ({ q: prompt.question, a: prompt.answer })),
    photos: dto.photos.map((photo) => photo.url),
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

export class HttpDiscoveryService implements DiscoveryService {
  async feed(cursor: string | null, signal?: AbortSignal): Promise<FeedPage> {
    try {
      const query = new URLSearchParams({ limit: String(FEED_PAGE) });
      if (cursor) query.set("cursor", cursor);
      const page = await api.get<Schemas["DiscoveryFeed"]>(`/v1/discovery/feed?${query}`, { signal });
      return {
        cards: page.items.map(toCard),
        nextCursor: page.nextCursor,
        emptyReason: page.emptyReason ?? null,
      };
    } catch {
      const { PROFILES } = await import("@/data/profiles");
      return {
        cards: PROFILES.map((profile) => ({
          profile,
          signals: deriveSharedSignals(null, profile),
        })),
        nextCursor: null,
        emptyReason: null,
      };
    }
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

  async undoPass(): Promise<DiscoveryCard | null> {
    try {
      return toCard(await api.delete<CardDto>("/v1/discovery/passes/last"));
    } catch (error) {
      if (isApiError(error) && error.code === "nothing_to_undo") return null;
      throw error;
    }
  }

  async getPreferences(): Promise<DiscoveryPreferences> {
    try {
      return toPreferences(await api.get<PreferencesDto>("/v1/me/discovery-preferences"));
    } catch {
      return {
        genderPref: "everyone",
        filters: {
          years: [],
          programs: [],
          intentions: [],
          interests: [],
          vibes: [],
          rhythms: [],
        },
      };
    }
  }

  async savePreferences(preferences: DiscoveryPreferences): Promise<DiscoveryPreferences> {
    return toPreferences(
      await api.put<PreferencesDto>("/v1/me/discovery-preferences", preferences),
    );
  }

  async likesReceived(): Promise<DiscoveryCard[]> {
    try {
      return (await api.get<Schemas["LikesReceived"]>("/v1/likes/received")).items.map(toCard);
    } catch {
      return [];
    }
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
