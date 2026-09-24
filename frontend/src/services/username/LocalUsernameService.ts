import { usernameCandidates } from "@/lib/username";
import { simulateLatency } from "../latency";
import type { UsernameAvailability, UsernameService } from "./UsernameService";

/** Names the app keeps for itself. */
const RESERVED = [
  "admin",
  "administrator",
  "campuscrush",
  "crush",
  "help",
  "moderator",
  "official",
  "root",
  "support",
  "team",
] as const;

/** How long the check pretends to take (ms). */
const CHECK_MS = 260;

/**
 * Checks handles against the people already in the prototype, on this device.
 * A real build asks the server and would also hold the name while signing up.
 */
export class LocalUsernameService implements UsernameService {
  private readonly taken: ReadonlySet<string>;

  constructor(taken: readonly string[]) {
    this.taken = new Set([...taken, ...RESERVED].map((name) => name.toLowerCase()));
  }

  async check(username: string): Promise<UsernameAvailability> {
    await simulateLatency(CHECK_MS);
    return this.taken.has(username.toLowerCase()) ? "taken" : "available";
  }

  async suggest(name: string, count = 3): Promise<string[]> {
    await simulateLatency(CHECK_MS);
    return usernameCandidates(name)
      .filter((handle) => !this.taken.has(handle))
      .slice(0, count);
  }
}
