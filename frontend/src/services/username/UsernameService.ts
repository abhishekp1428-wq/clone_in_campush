/**
 * Whether a handle can be claimed. In a real build this is a server call (the
 * answer can change between asking and saving), so the UI always treats it as
 * something it has to wait for.
 */
export type UsernameAvailability = "available" | "taken";

export interface UsernameService {
  /** Whether `username` is free. Callers pass a well-formed handle. */
  check(username: string): Promise<UsernameAvailability>;
  /** Free handles built from a display name, best first. */
  suggest(name: string, count?: number): Promise<string[]>;
}
