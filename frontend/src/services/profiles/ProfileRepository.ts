import type { DiscoveryProfile, ProfileId } from "@/types";

/** Read access to the students the viewer can discover and match with. */
export interface ProfileRepository {
  list(): readonly DiscoveryProfile[];
  getById(id: ProfileId): DiscoveryProfile | undefined;
}
