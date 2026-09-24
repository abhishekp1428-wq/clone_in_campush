// Rules for the student's handle (@abhay). Pure: what a handle may look like and
// what to suggest from a name. Whether one is free is a service question
// (services/username), because a real build would ask a server.
import { stableHash } from "./hash";

export const USERNAME_LIMITS = { min: 3, max: 20 } as const;

/** Typed input, made into a legal handle: lowercase, `a–z 0–9 . _`. */
export function sanitizeUsername(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9._]/g, "")
    // Two separators in a row read as a typo, so keep the first.
    .replace(/[._]{2,}/g, (run) => run.slice(0, 1))
    .slice(0, USERNAME_LIMITS.max);
}

/** Why this handle can't be used yet, or null when its shape is fine. */
export function usernameProblem(value: string): string | null {
  if (value.length === 0) return "Pick a username.";
  if (value.length < USERNAME_LIMITS.min) {
    return `At least ${USERNAME_LIMITS.min} characters.`;
  }
  if (!/^[a-z]/.test(value)) return "Start with a letter.";
  if (/[._]$/.test(value)) return "Can't end with . or _";
  return null;
}

/** Whether `value` is a legal handle (says nothing about it being free). */
export function isUsernameWellFormed(value: string): boolean {
  return usernameProblem(value) === null;
}

/**
 * Handle ideas for a display name, best first and always well-formed. Callers
 * drop the ones already taken. Deterministic: the same name always suggests the
 * same handles.
 */
export function usernameCandidates(name: string): string[] {
  const parts = name
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((part) => part !== "");
  const [first = "", second = "", third = ""] = parts;
  const base = first || sanitizeUsername(name) || "student";
  const seed = stableHash(name.toLowerCase());
  const ideas = [
    base,
    second ? base + second : "",
    second ? `${base}.${second}` : "",
    second ? `${base}_${second.slice(0, 1)}` : "",
    third ? base + third : "",
    `${base}${(seed % 90) + 10}`,
    `${base}.${((seed >> 8) % 900) + 100}`,
    `the${base}`,
  ];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const idea of ideas) {
    const handle = sanitizeUsername(idea);
    if (!isUsernameWellFormed(handle) || seen.has(handle)) continue;
    seen.add(handle);
    out.push(handle);
  }
  return out;
}
