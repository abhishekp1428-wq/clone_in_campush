# Phase 20 testing (admin console)

## Before

`tests/admin/` held one file, `test_admin_security.py`: eight tests over DTO
validation and one role-helper. Nothing called an endpoint. That is precisely
why two defects survived — a sign-in that accepted any six digits, and an
audit write that made **every** administrative action fail on a foreign key.
A single successful login test would have caught both.

## Now

### `tests/admin/test_admin_login.py` (13 tests)

The second factor:

| Test | What it holds |
|---|---|
| `test_the_enrolled_code_signs_the_operator_in` | The happy path, end to end — and therefore that an admin action can commit at all |
| `test_a_guessed_six_digit_code_is_refused[000000, 123456, 999999]` | The P0: any six digits used to work |
| `test_a_code_from_another_secret_is_refused` | A valid code from a different secret is not accepted |
| `test_an_expired_code_is_refused` | A code from ten steps ago is outside the window |
| `test_a_code_cannot_be_used_twice` | Replay protection: a spent step is refused |
| `test_an_unknown_or_revoked_account_cannot_sign_in` | Both answer `invalid_admin_credentials`, so the error does not reveal which addresses are operators |
| `test_a_wrong_code_and_an_unknown_address_get_the_same_answer` | Same status, code and title, so a wrong code doesn't confirm the address is an operator |
| `test_five_wrong_codes_lock_the_address_even_against_the_right_one` | The guessing limit: the sixth try gets 429 with `Retry-After`, even with the live code |
| `test_a_mistake_or_two_does_not_lock_anyone_out` | Four wrong codes, then the right one still signs in |
| `test_an_unknown_address_locks_like_a_real_one` | The lock doesn't reveal operators either |
| `test_one_network_cannot_work_through_a_list_of_addresses` | Twenty refusals from one network lock it, whatever the address |

The boundary with students:

| Test | What it holds |
|---|---|
| `test_a_student_session_is_not_an_admin_session` | A signed-in student gets 401 on `/me`, `/cases` and `/audit-logs` |
| `test_the_console_needs_a_credential` | No credential, `401 admin_authentication_required` |
| `test_a_made_up_bearer_token_is_refused` | A random 64-char token is not a session |

Least privilege:

| Test | What it holds |
|---|---|
| `test_support_cannot_act_on_a_moderation_case` | A `support` token calling the decide route directly gets `403 insufficient_permissions` — the server refuses, not just the UI |

### `tests/admin/test_totp.py` (18 tests)

TOTP against **RFC 6238 Appendix B's own SHA-1 vectors**, all six of which
match. This is the test that says a real authenticator app will interoperate:
the login tests generate codes with the same `code_at` the server verifies
with, so on their own they prove only self-consistency — a wrong digest,
period or truncation would pass every one of them and then reject every code
Google Authenticator produced.

Also: the ±1 step window and its edges, a spent step, non-codes, a corrupt
stored secret failing the sign-in rather than raising, a pasted lower-case
grouped secret, and the `otpauth://` URI's contents.

### `tests/admin/test_admin_security.py` (8, unchanged)

DTO validation and the role helper. Kept: they are cheap and still correct.

## Commands

```powershell
cd backend; .venv\Scripts\python -m pytest tests/admin -q
```

## Not covered by automated tests

- The console's screens have no component tests. They are thin: each panel
  calls one service method and renders loading, error, empty or rows. The
  authority they depend on is tested above, server-side.
- Rate limiting on `/v1/admin/auth/login` is a WAF rule (MW-047), not
  application code, so there is nothing here to assert.
- Enrolment in a specific app's UI. Interoperability itself **is** now covered,
  by the RFC 6238 vectors above; what is not covered is one vendor's scanner
  reading our QR code, which MW-046 confirms when the first operator enrols.
