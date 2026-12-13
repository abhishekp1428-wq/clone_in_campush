# Phase 7 implementation

## Backend: `app/modules/profiles/`

| File | Responsibility |
|---|---|
| `catalog.py` | The answer catalogue (interests, vibes, rhythms, hangouts, programs, years, campus locations, intents, red flags, prompt sets) and `Limits`. A test compares it with `frontend/src/config/onboarding.ts`, so the two can't drift |
| `rules.py` | Cleaning (control characters dropped, whitespace collapsed, like the app's `cleanCustomAnswer`) and every check. Ages are counted on the campus calendar (IST). Problems are collected per field and returned together as 422 `profile_invalid` with `fields` |
| `service.py` | `complete_onboarding`, `edit_profile` (optimistic concurrency on `version`), `load_bundle`, `public_profile` (blocked pairs, suspended or unfinished profiles → 404), `available_usernames`, `completeness` |
| `private_service.py` | Red flags: replace and read (encrypted custom text). **Allow-listed** for `private` tables |
| `onboarding_service.py` | Encrypted drafts: load, save (last write wins), clear. **Allow-listed** for `private` tables |
| `schemas.py` | Separate DTOs per audience (no shared base class) |
| `router.py` | `/v1/profile/*` and `/v1/profiles/{username}`. All endpoints need `CurrentStudentDep` (session + college + passed live check, `verification/deps.py`) and the trusted origin |

Supporting pieces:

- **`app/core/crypto.py`:**
  - AES-256-GCM field encryption with a versioned keyring (`FIELD_ENCRYPTION_KEYS`).
  - Associated data `purpose:owner` binds each value to its use and its student.
- **Migration `8d4e2f1a9c3b`:** allows a third prompt (Edit profile's limit).
- **Session:** `SessionUser` and `/v1/me` gain `profileComplete`, so the app fetches the profile only when one exists.

### Rules the server enforces (and the boundaries tested)

| Answer | Rule |
|---|---|
| Name | 2–40 letters or digits (any script), spaces, `. ' -` |
| Username | 3–20; `a-z`, `0-9`, `.`, `_`; starts with a letter; no doubled or trailing separator; not reserved; unique |
| Birth date | 18–100 on the campus calendar; not in the future |
| Identity | One of five; self-description 2–40 |
| Program, year, campus location | Catalogue value (any case) or own words ≤ 30 (campus location optional) |
| Semester | `Semester 1`–`Semester 10` |
| Graduation year | Last year to 8 years ahead |
| City | 2–40 letters and `. ' -` |
| Intent | One of eight, or own words 1–100 |
| Interests, vibes, rhythm, hangout | 3–8, 1–3, 1–3, 1–2; catalogue or own words ≤ 30; duplicates dropped |
| Red flags | 1–5 including one in their own words (≤ 100); only known ids |
| Prompts | Onboarding 2, Edit profile 0–3; bank or own question ≤ 70 (gets a trailing "…"); answers 3–160; questions distinct |
| Bio | 8–180 |
| Anything another student reads (name, username, city, campus location, own-words intent, interests, vibes, rhythm, hangout, prompts, bio) | No phone number, handle, link or other app, on any plan (`chat/contact.py`: a number is 7 digits or more written as one, or ten digits from a 6 to 9 in the text once the times, years and dates that stand alone are out; `@ name` with a space only with a digit or `_`; "snap" only where it reads as the app). Each field is read, then the whole profile as one text (`rules.check_read_together`), so half a number in the bio and half in a prompt is refused, on the changed field that completes it; read as one text, numbers of one or two digits count for nothing and the ten digits begin where a number is written. New words only: what's on the profile already stays and doesn't block another edit, or a detail it already held |

## Frontend

| Piece | Change |
|---|---|
| `services/profiles/HttpProfileService` | Onboarding progress (get, save), complete, own profile, edit. Progress is sent without the college or photos |
| `services/username/HttpUsernameService` | The server says which handles are free; replaces `LocalUsernameService`, which checked against the bundled demo profiles |
| `state/AppProvider` | `currentUser` is built from the server's `OwnProfileResponse` (plus local photos), and `onboardingComplete` means "the server has a profile". It is fetched at start-up and after sign-in when `profileComplete`; if it can't load, the retry screen shows. `saveProfile` edits through the API and reloads the newest profile on a version conflict |
| `state/persistence` | Stores only `profilePhotos`, settings, plan and social state per student. The local profile and local drafts are retired |
| `pages/Onboarding` | Loads progress from the server (loading and error states), autosaves after each change, completes through the API ("Saving…" on the confirm button), and on 422 reopens the first question with a problem |
| `pages/EditProfile` | Saves through the API (saving state, validation, conflict and network errors); the college shows as the verified one, not a picker |
| `components/onboarding/StudyStep` | The college is shown as verified ("From your college email") instead of a picker |
| Types | `UserProfile` loses `redFlags`/`customRedFlag` and gains `version`; `parseUserProfile`, `buildUserProfile`, `readIntent` and the local draft module were removed as dead code |
| Help and Privacy pages | Say what now lives on the server |
