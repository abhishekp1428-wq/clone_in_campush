import type { DiscoveryProfile, ProfileId } from "@/types";
import type { ProfileRepository } from "./ProfileRepository";

/** Serves the bundled mock profiles. */
export class LocalProfileRepository implements ProfileRepository {
  private readonly profiles: readonly DiscoveryProfile[];
  private readonly byId: ReadonlyMap<ProfileId, DiscoveryProfile>;

  constructor(profiles: readonly DiscoveryProfile[]) {
    this.profiles = profiles;
    this.byId = new Map(profiles.map((profile) => [profile.id, profile]));
  }

  list(): readonly DiscoveryProfile[] {
    return this.profiles;
  }

  getById(id: ProfileId): DiscoveryProfile | undefined {
    return this.byId.get(id);
  }
}
