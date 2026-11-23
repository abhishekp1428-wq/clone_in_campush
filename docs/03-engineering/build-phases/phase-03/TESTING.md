# Phase 3 testing

| Requirement from the brief | Test |
|---|---|
| Missing required variable fails startup | `test_config.py::test_missing_database_url_fails`, `test_missing_app_env_fails` |
| Invalid value fails startup | `test_config.py::test_invalid_values_fail` (8 cases); `test_deployed_environments_require_tls_and_https` (http origin, non-TLS Redis, non-TLS PostgreSQL, SQL echo) for staging and production |
| Development config works | `test_development_and_local_accept_plain_connections`; `test_env_file_is_read` (`APP_ENV=development`) |
| Test config works | Every test runs on `APP_ENV=test` settings |
| Production config schema accepted | `test_deployed_environments_require_tls_and_https` (valid production/staging sets load; docs off in production, JSON logs) |
| Env vars override the file; process environment is read | `test_environment_variables_override_the_env_file`, `test_load_settings_reads_the_process_environment` |
| Secrets don't appear in logs | `test_startup_log_contains_no_secrets` (real app lifespan; DB password and URL absent); `test_secrets_are_not_printed`; `test_logging.py` redaction tests |
| `.env.example` contains no secrets | `test_env_templates_contain_no_secrets` (backend + frontend) |
| Every setting is documented in the template | `test_backend_env_template_documents_every_setting` (caught a real gap during this phase: `DATABASE_ECHO`) |
| Git ignores local secret files | `test_git_ignores_local_secret_files` (6 paths, using `git check-ignore`) |

Results:
- **75 passed**.
- Ruff, format and mypy strict: clean.
- The CI workflow runs the same commands. It has not been executed on GitHub yet: pushing is the owner's decision.
