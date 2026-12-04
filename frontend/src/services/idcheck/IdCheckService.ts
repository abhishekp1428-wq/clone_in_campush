export type IdCardKind = "college_id" | "library_card";
export type IdCheckStatus = "none" | "pending" | "approved" | "rejected";

/** Where a student's college ID or library card stands. */
export interface IdCheck {
  status: IdCheckStatus;
  kind: IdCardKind | null;
  /** Only on a refusal (or a card whose validity ended): a code, e.g. `roll_mismatch`. */
  reason: string | null;
  /** The server's words for `reason`: what to do differently. */
  message: string | null;
  submittedAt: number | null;
  decidedAt: number | null;
}

/**
 * Proving which student. The live check proves a real person is there; the
 * card says who. The server reads the card and answers in the same request:
 * approved, or refused with a reason and what to do.
 *
 * The photo is sent once, read in memory and dropped: it is never stored and
 * never comes back.
 *
 * Failures are ApiErrors: `id_check_done` / `id_check_in_progress` (409),
 * `photo_unusable` / `date_of_birth_required` (422), `id_check_unavailable` (503),
 * `human_verification_required` (403, the live check comes first), `rate_limited`.
 */
export interface IdCheckService {
  status(signal?: AbortSignal): Promise<IdCheck>;
  /**
   * Sends a photo of the card (base64 JPEG, no `data:` prefix). Library cards
   * print no date of birth, so `dateOfBirth` (YYYY-MM-DD) is required for them.
   */
  submit(kind: IdCardKind, photo: string, dateOfBirth?: string): Promise<IdCheck>;
}
