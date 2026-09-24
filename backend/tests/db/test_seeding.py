"""Development seed data can never reach test, staging or production."""

from __future__ import annotations

import pytest

from app.core.config import AppEnv
from app.db.seeding import SeedingNotAllowedError, assert_dev_seed_allowed


@pytest.mark.parametrize("environment", [AppEnv.LOCAL, AppEnv.DEVELOPMENT])
def test_dev_seed_allowed_locally(environment: AppEnv) -> None:
    assert_dev_seed_allowed(environment)


@pytest.mark.parametrize("environment", [AppEnv.TEST, AppEnv.STAGING, AppEnv.PRODUCTION])
def test_dev_seed_refused_elsewhere(environment: AppEnv) -> None:
    with pytest.raises(SeedingNotAllowedError, match=environment.value):
        assert_dev_seed_allowed(environment)
