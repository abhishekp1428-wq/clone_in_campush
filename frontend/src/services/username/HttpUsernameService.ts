import { usernameCandidates } from "@/lib/username";
import { api } from "@/services/api";
import type { components } from "@/services/api/schema.gen";
import type { UsernameAvailability, UsernameService } from "./UsernameService";

type AvailabilityDto = components["schemas"]["UsernameCheckResponse"];

/** The server says which handles are free (a handle the student already owns counts as free). */
export class HttpUsernameService implements UsernameService {
  private async available(usernames: string[]): Promise<string[]> {
    if (usernames.length === 0) return [];
    const result = await api.post<AvailabilityDto>("/v1/profile/usernames/availability", {
      usernames: usernames.slice(0, 10),
    });
    return result.available;
  }

  async check(username: string): Promise<UsernameAvailability> {
    const free = await this.available([username]);
    return free.includes(username.toLowerCase()) ? "available" : "taken";
  }

  async suggest(name: string, count = 3): Promise<string[]> {
    const free = await this.available(usernameCandidates(name));
    return free.slice(0, count);
  }
}
