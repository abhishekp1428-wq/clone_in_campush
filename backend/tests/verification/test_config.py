"""Liveness configuration: the local stand-in can never run in a deployed environment."""

from __future__ import annotations

import pytest
from pydantic import ValidationError

from app.modules.verification.providers import (
    LocalDevLivenessProvider,
    RekognitionLivenessProvider,
    build_liveness_provider,
)
from tests.conftest import TEST_LIVENESS_ROLE_ARN, deployed_overrides, make_settings


@pytest.mark.parametrize("env", ["development", "staging", "production"])
def test_the_local_provider_is_refused_outside_local_and_test(env: str) -> None:
    overrides = deployed_overrides(env) if env != "development" else {"app_env": "development"}
    overrides["liveness_provider"] = "local_dev"
    with pytest.raises(ValidationError, match="local_dev is only for local and test"):
        make_settings(**overrides)


@pytest.mark.parametrize("env", ["local", "test"])
def test_the_local_provider_runs_locally(env: str) -> None:
    provider = build_liveness_provider(make_settings(app_env=env))
    assert isinstance(provider, LocalDevLivenessProvider)


def test_deployed_environments_get_rekognition() -> None:
    provider = build_liveness_provider(make_settings(**deployed_overrides("production")))
    assert isinstance(provider, RekognitionLivenessProvider)
    assert provider.region == "ap-south-1"


@pytest.mark.parametrize(
    ("overrides", "message"),
    [
        ({"liveness_region": ""}, "LIVENESS_REGION"),
        ({"liveness_client_role_arn": ""}, "LIVENESS_CLIENT_ROLE_ARN"),
        ({"liveness_client_role_arn": "arn:aws:iam::123:user/bob"}, "LIVENESS_CLIENT_ROLE_ARN"),
    ],
)
def test_rekognition_needs_a_region_and_a_role(overrides: dict[str, str], message: str) -> None:
    values = {
        "liveness_provider": "aws_rekognition",
        "liveness_region": "ap-south-1",
        "liveness_client_role_arn": TEST_LIVENESS_ROLE_ARN,
        **overrides,
    }
    with pytest.raises(ValidationError, match=message):
        make_settings(**values)


@pytest.mark.parametrize("threshold", [49.9, 100.1])
def test_the_threshold_stays_in_range(threshold: float) -> None:
    with pytest.raises(ValidationError):
        make_settings(liveness_confidence_threshold=threshold)
