# Phase 7 API

All endpoints require a verified student:

- 401 without a session;
- 403 `college_verification_required` without a verified college;
- 403 `human_verification_required` before the live check passes.

State-changing requests also require the trusted `Origin`.

## Onboarding

| Method + path | Body → response | Errors |
|---|---|---|
| `GET /v1/profile/onboarding` | → `{ phase, stepIndex, data, completed, updatedAt }` (`updatedAt` null: nothing saved yet) | — |
| `PUT /v1/profile/onboarding` | `{ phase: "intro"\|"question", stepIndex: 0–15, data: DraftAnswers }` → 204 | 409 `onboarding_already_completed`; 422 for oversize or unknown fields (the college and photos aren't accepted) |
| `POST /v1/profile/onboarding/complete` | `ProfileAnswers` → **201** `OwnProfileResponse` | 422 `profile_invalid` (+ `fields`); 409 `onboarding_already_completed`; 409 `username_taken` (race) |

`ProfileAnswers` has these fields:

- **About them:** `name, username, birthDate (YYYY-MM-DD), identity, selfDescription`.
- **Study and place:** `program, year, semester, graduationYear, city, campusLocation`.
- **Intent:** `intention (intent id or "custom"), customIntention`.
- **Selections:** `interests[], vibes[], campusRhythm[], firstHangout[], redFlags[], customRedFlag`.
- **Writing:** `prompts[{question, answer}], bio`.

## Own profile

| Method + path | Body → response | Errors |
|---|---|---|
| `GET /v1/profile/me` | → `OwnProfileResponse` | 404 `profile_not_found` |
| `PATCH /v1/profile/me` | `{ version, …any editable field }` → `OwnProfileResponse` (version + 1) | 409 `profile_version_conflict`; 422 `profile_invalid`; 404 |
| `GET /v1/profile/me/private-preferences` | → `{ redFlags[], customRedFlag }` | 404 |
| `PUT /v1/profile/me/private-preferences` | `{ redFlags[], customRedFlag }` → same | 422 |
| `POST /v1/profile/usernames/availability` | `{ usernames: string[1..10] }` → `{ available: string[] }` (well-formed, unreserved, free or already theirs) | 429 (120/min per student) |

`OwnProfileResponse` contains:

- `username, name, birthDate, age, identity, selfDescription, college{id, slug, name, city}`;
- `program, year, semester, graduationYear, city, campusLocation, intention, customIntention`;
- `interests, vibes, campusRhythm, firstHangout, prompts[{question, answer, isCustom}]`;
- `bio, completeness, onboardingCompletedAt, version`.

The college and the birth date are not editable: `college` and `birthDate` aren't `ProfileEdit` fields, so sending them is a 422.

## Other students

`GET /v1/profiles/{username}` → `PublicProfileResponse`:

- **Fields:** `username, name, age, college, program, year, city, campusLocation, intention, customIntention, interests, vibes, campusRhythm, firstHangout, prompts, bio, verified`.
- **Never included:** birth date, identity, email or red flags.
- **404** `profile_not_found` for unknown, unfinished or suspended profiles, and for blocked pairs in either direction.

## Changed

`SessionUser` (session and sign-in results) and `GET /v1/me` gain `profileComplete: boolean`.
