"""Seed data policy.

Three kinds of data, never mixed:

* **Reference data** (the product's plans): written by migrations, identical in
  every environment.
* **Development seed data** (demo colleges and demo students for trying the app
  locally): written only by ``python -m app.cli seed dev``, and only when
  ``APP_ENV`` is ``local`` or ``development``. It is refused, not skipped, in
  test, staging and production.
* **Test fixtures**: created inside each test by ``tests/**`` factories and
  truncated after the test.
"""

from __future__ import annotations

from app.core.config import AppEnv

DEV_SEED_ENVIRONMENTS = frozenset({AppEnv.LOCAL, AppEnv.DEVELOPMENT})


class SeedingNotAllowedError(RuntimeError):
    pass


def assert_dev_seed_allowed(environment: AppEnv) -> None:
    if environment not in DEV_SEED_ENVIRONMENTS:
        raise SeedingNotAllowedError(
            f"development seed data is refused in APP_ENV={environment.value}; "
            "allowed only in: " + ", ".join(sorted(env.value for env in DEV_SEED_ENVIRONMENTS))
        )
