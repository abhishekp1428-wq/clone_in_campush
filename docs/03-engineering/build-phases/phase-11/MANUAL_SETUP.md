# Phase 11: Manual setup

Nothing new is needed to run Phase 11 locally. For deployed environments:

1. **Apply the migration.** Run `alembic upgrade head` (it adds `duo_members`,
   the moderation tables and `outbox_events`, and backfills Duo members and
   cases). It's safe on existing data.
2. **MW-035: moderation operators and policy.** Name who may act and write the
   policy. Operators run the CLI as a one-off ECS task with the API's task
   definition:

   ```
   python -m app.cli moderation cases
   python -m app.cli moderation case --id <case id>
   python -m app.cli moderation act --case <case id> --action warn --reason "…" --operator "Your Name"
   python -m app.cli moderation suspend --email <address> --reason "…" --operator "Your Name"
   python -m app.cli moderation restore --email <address> --reason "…" --operator "Your Name"
   ```

3. **MW-036: alarm on failed outbox events.** Add a CloudWatch Logs metric
   filter for `outbox_event_failed` and an alarm. After fixing the cause, run:

   ```
   python -m app.cli outbox failed
   python -m app.cli outbox retry --all
   ```

4. **MW-037 (optional): a dedicated worker.** Set `OUTBOX_WORKER=external` on
   the API and run `python -m app.worker` as its own service.

The rows, with verification steps, are in
`docs/03-engineering/build-phases/phase-11-20/MANUAL_WORK_REQUIRED.md`. MW-028 (reviewing
reports) now points to the same CLI.

## Settings

| Variable | Default | Meaning |
|---|---|---|
| `OUTBOX_WORKER` | `embedded` | `embedded`: the API delivers outbox events. `external`: only `python -m app.worker` does. Several dispatchers can run: each event is claimed once |
