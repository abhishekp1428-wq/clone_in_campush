"""Human check configuration: the local stand-in can never run in a deployed environment."""

from __future__ import annotations

import pytest
from pydantic import ValidationError

from app.modules.verification.providers import (
    FaceChallengeChecker,
    LocalDevChecker,
    build_liveness_checker,
)
from tests.conftest import deployed_overrides, make_settings


@pytest.mark.parametrize("env", ["development", "staging", "production"])
def test_the_local_checker_is_refused_outside_local_and_test(env: str) -> None:
    overrides = deployed_overrides(env) if env != "development" else {"app_env": "development"}
    overrides["liveness_provider"] = "local_dev"
    with pytest.raises(ValidationError, match="local_dev is only for local and test"):
        make_settings(**overrides)


@pytest.mark.parametrize("env", ["local", "test"])
def test_the_local_checker_runs_locally(env: str) -> None:
    checker = build_liveness_checker(make_settings(app_env=env))
    assert isinstance(checker, LocalDevChecker)


def test_deployed_environments_judge_faces() -> None:
    checker = build_liveness_checker(make_settings(**deployed_overrides("production")))
    assert isinstance(checker, FaceChallengeChecker)


def test_amazon_is_no_longer_a_choice() -> None:
    with pytest.raises(ValidationError):
        make_settings(liveness_provider="aws_rekognition")
