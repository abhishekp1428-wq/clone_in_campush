# Phase 5 security

| Bypass attempt | Why it fails | Test |
|---|---|---|
| Edit the app (or call the API directly) to skip the domain check | There is no client check: the API refuses non-college addresses before creating a challenge or sending mail | `test_only_college_addresses_get_a_code`, E2E "the server refuses…" |
| `student@cs.example.edu`, `student@example.edu.evil.com`, `student@notexample.edu` | Exact domain match on the normalised address | same test (parametrised) |
| Personal Google account registered with a college address (Google marks it `email_verified`) | Requires `hd` equal to the college's domain: only accounts the college's Google Workspace manages carry it | `test_google_accounts_not_managed_by_the_college_are_refused[personal-account-with-college-address]` |
| Another institution's Workspace account (`hd=other.edu`) | `hd` must equal the matched domain | `…[other-workspace]` |
| Google sign-in on a domain whose mail isn't Google | Google sign-in is per-domain and off by default (`--google` only after checking MX) | `test_google_can_be_turned_off_for_a_domain` |
| College or domain removed after sign-up | Deactivation stops new codes and sign-ins at once (including a code already sent); member-only endpoints answer 403 for a deactivated college | `test_a_domain_deactivated_after_the_code_was_sent_blocks_sign_in`, `test_a_deactivated_college_loses_member_access` |
| Operator mistake: adding `gmail.com` | The CLI refuses consumer webmail domains and malformed hostnames | `test_bad_or_public_domains_are_refused` |
| Frontend asserting a college | The membership comes only from sign-in results; the session type requires it, and a session without one is ended | `session.test.tsx` ("ends a session whose account never verified a college") |

Records:

- `college_memberships` holds one row per user (the current college).
- `college_verifications` is append-only; each sign-in adds a row, with the code challenge id for email codes.
- Audit actions: `college.verified`, plus the operator actions `college.created`, `college.domain_added`, `college.(de)activated`, `college.domain_(de)activated` and `college.domain_google_changed`.

**Enumeration:** telling someone that an address is not on a college domain reveals only the public list of supported domains (`GET /v1/colleges`), never whether an account exists.
