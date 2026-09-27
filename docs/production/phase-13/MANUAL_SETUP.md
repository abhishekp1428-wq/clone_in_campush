# Phase 13: Manual setup

1. **Apply the migration**: `alembic upgrade head`. It adds `duo_messages`,
   `message_reactions` and `user_settings`, plus two columns.
2. **The encryption key covers messages now.** Message text is encrypted with
   the keys in `FIELD_ENCRYPTION_KEYS` (MW-021), the same as private red flags.
   - To rotate: add the new key *first* in the list and keep the old ones.
     Messages written with an old key stay readable while it's listed.
   - Losing a key makes that key's messages unreadable. Back the secret up the
     way MW-021 says.
3. **Moderators** looking at a reported message use
   `python -m app.cli moderation case --id <case id> --operator "Your Name"`.
   The view is audited (MW-035).

No new external services or settings. Message retention when a Duo ends is
Phase 16 (decision D6).
