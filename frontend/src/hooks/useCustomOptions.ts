import { useState } from "react";
import { findOption } from "@/lib/customAnswers";

/**
 * An answer list plus the student's own typed-in answers. Custom answers that
 * are already chosen (from a saved draft or profile) are listed after the
 * built-in options, and ones added on this visit stay listed even when
 * deselected, so a slip of the finger doesn't lose what they wrote.
 */
export function useCustomOptions(
  builtIn: readonly string[],
  chosen: readonly string[],
): {
  options: string[];
  /** The listed option equal to `value` (any case), or `value` itself, now listed. */
  resolve: (value: string) => string;
} {
  const [extras, setExtras] = useState<readonly string[]>(() =>
    chosen.filter((value) => value !== "" && !builtIn.includes(value)),
  );

  const options = [...builtIn, ...extras];
  for (const value of chosen) {
    if (value !== "" && !options.includes(value)) options.push(value);
  }

  const resolve = (value: string): string => {
    const existing = findOption(options, value);
    if (existing !== undefined) return existing;
    setExtras((list) => [...list, value]);
    return value;
  };

  return { options, resolve };
}
