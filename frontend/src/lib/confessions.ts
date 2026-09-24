// Rules for what can go on the confessions wall. A confession is about the
// person writing it: it can't name, tag or give a way to reach anyone.
import { cleanCustomAnswer } from "./customAnswers";

export const CONFESSION_LIMITS = { min: 10, max: 280 } as const;

/** An @handle, an email address, or a phone number. */
const IDENTIFYING = [/@[a-z0-9._]{2,}/i, /\S+@\S+\.\S+/, /(?:\d[\s-]?){10}/];

/** Why `text` can't be posted yet, or null. */
export function confessionProblem(text: string): string | null {
  const clean = cleanCustomAnswer(text);
  if (clean.length < CONFESSION_LIMITS.min) return "Say a little more.";
  if (clean.length > CONFESSION_LIMITS.max) {
    return `Keep it under ${CONFESSION_LIMITS.max} characters.`;
  }
  if (IDENTIFYING.some((pattern) => pattern.test(clean))) {
    return "Leave out @handles and contact details. Confessions are about you, not anyone else.";
  }
  return null;
}

export type ConfessionSort = "latest" | "loved" | "mine";
