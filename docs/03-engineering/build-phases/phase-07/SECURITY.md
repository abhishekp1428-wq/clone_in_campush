# Phase 7 security

## Red flags stay private

| Layer | Control | Test |
|---|---|---|
| Schema | Stored only in the `private` schema (Phase 2); public profile tables have no such columns | `tests/db/test_privacy.py` |
| Code | Only `private_service.py` and `onboarding_service.py` may import private models (AST allow-list test) | `test_only_allowed_modules_import_private_models` |
| DTOs | `OwnProfileResponse` and `PublicProfileResponse` have no red-flag, birth, email or identity fields (the public one); there is no shared base class to inherit one by accident | `test_public_dto_has_no_private_fields`, `test_public_profiles_hide_private_and_personal_fields` |
| Responses | Red flags appear only in `/v1/profile/me/private-preferences`; the own-profile response text contains none of them | `test_red_flags_only_through_private_preferences` |
| Frontend | The app's profile object has no red-flag fields; onboarding holds them only while being answered | `userProfileFrom` test |
| Later phases | Discover, Likes You, matches and Duo will serialise `PublicProfileResponse` (or narrower); none can reach the private service | Enforced by the allow-list test |

## Encryption at rest

- **What's encrypted:** red flags in the student's own words, and the whole onboarding draft (it holds red flags and the birth date).
- **How:** AES-256-GCM with a random 96-bit nonce per value; associated data `purpose:user id`.
  - A ciphertext moved to another row, another student or another purpose fails to decrypt.
  - Tampering is detected.
- **Keys:** `FIELD_ENCRYPTION_KEYS` in Secrets Manager (MW-021).
  - In deployed environments, each secret must be 43+ random characters with no placeholder markers.
  - The key is SHA-256 of the secret.

**Rotation:**

1. Prepend a new `id:secret` pair; new writes use it, and old values still decrypt.
2. Rewrite old values: drafts are rewritten by the next autosave or deleted at completion; red flags are rewritten on the next save of private preferences. (A one-off rewrite command can be added when a rotation is actually scheduled.)
3. Remove the old pair once `needs_rewrite` finds nothing left.

`test_rotation_keeps_old_values_readable` covers steps 1 and 3.

## Authorization

- Every profile endpoint needs a verified student (session + college + live check).
- There is no endpoint that names another student's profile for writing: `/v1/profile/me` is always the caller's.
- Public profiles hide blocked pairs in both directions, and suspended or unfinished profiles.
- Edits use optimistic concurrency (`version`), so a stale tab can't overwrite newer changes.

## Validation

All rules are enforced by the server (see [IMPLEMENTATION.md](IMPLEMENTATION.md)). Request bodies reject unknown fields, which is how an attempt to set the college or photos fails. List and text sizes are bounded before the rules run. Problems come back per field, and the app shows the first one.

## Logging

The redaction processor already masks keys matching `red_flag`, `birth` and `dob`. No profile content is logged. Audit rows record `profile.created`, and `profile.updated` with the list of changed field names only.
