import type { DiscoveryProfile, ProfileId } from "@/types";

/**
 * Other students' profiles this session has seen from the server (Discover,
 * people who like you, a profile view). Screens that refer to someone by id
 * (Matches, a Duo) read them from here. Nothing is stored on the device.
 */
const known = new Map<ProfileId, DiscoveryProfile>();

export const profileCache = {
  remember(profile: DiscoveryProfile): void {
    known.set(profile.id, profile);
  },
  get(id: ProfileId): DiscoveryProfile | undefined {
    return known.get(id);
  },
  /** Forgets everyone (signing out). */
  clear(): void {
    known.clear();
  },
};
