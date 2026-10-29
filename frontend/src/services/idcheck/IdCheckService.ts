export type IdCardKind = "college_id" | "library_card";
export type IdCheckStatus = "none" | "pending" | "approved" | "rejected";

/** Where a student's college ID or library card stands. */
export interface IdCheck {
  status: IdCheckStatus;
  kind: IdCardKind | null;
  /** Only on a refusal: what to do differently. */
  reason: string | null;
  submittedAt: number | null;
  decidedAt: number | null;
}

/**
 * Proving which student. The live check proves a real person is there; this
 * says who.
 *
 * Nothing here ever returns the photograph: it exists only for the operator
 * who decides, and is deleted with the decision.
 *
 * Failures are ApiErrors: `id_check_pending` / `id_check_done` (409),
 * `photo_not_found` / `photo_not_ready` (422).
 */
export interface IdCheckService {
  status(signal?: AbortSignal): Promise<IdCheck>;
  /** Sends a photo uploaded with the `id_card` purpose and processed. */
  submit(kind: IdCardKind, mediaAssetId: string): Promise<IdCheck>;
}
