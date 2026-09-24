// Rules for answers students type themselves instead of picking from a list
// ("Add your own" in onboarding and Edit profile).

/** A typed answer, tidied: control characters dropped and runs of spaces collapsed. */
export function cleanCustomAnswer(value: string): string {
  return value.replace(/\p{Cc}/gu, "").replace(/\s+/g, " ").trim();
}

/** The option in `options` equal to `value` ignoring case, if there is one. */
export function findOption(
  options: readonly string[],
  value: string,
): string | undefined {
  const wanted = value.toLocaleLowerCase();
  return options.find((option) => option.toLocaleLowerCase() === wanted);
}

/** Written prompts read like the built-in ones, which trail off with "…". */
export function toPromptQuestion(value: string): string {
  return /[.?!…:]$/.test(value) ? value : `${value}…`;
}
