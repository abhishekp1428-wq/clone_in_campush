"""Media configuration: no local store, keys or stand-ins in deployed environments."""

from __future__ import annotations

from typing import Any

import pytest
from pydantic import ValidationError

from tests.conftest import TEST_S3_SECRET_KEY, deployed_overrides, make_settings


@pytest.mark.parametrize("env", ["staging", "production"])
@pytest.mark.parametrize(
    ("overrides", "message"),
    [
        (
            {
                "media_s3_endpoint_url": "http://localhost:9000",
                "media_access_key_id": None,
                "media_secret_access_key": None,
            },
            "stores media in Amazon S3",
        ),
        (
            {
                "media_s3_endpoint_url": "https://s3.example.com",
                "media_access_key_id": "campus-crush-local",
                "media_secret_access_key": "campus-crush-local-only",
            },
            "stores media in Amazon S3",
        ),
        ({"media_access_key_id": "AKIAEXAMPLE", "media_secret_access_key": "x"}, "task role"),
        ({"media_bucket": "campus-crush-media-local"}, "its own MEDIA_BUCKET"),
    ],
)
def test_deployed_media_uses_s3_with_the_task_role(
    env: str, overrides: dict[str, Any], message: str
) -> None:
    with pytest.raises(ValidationError, match=message):
        make_settings(**{**deployed_overrides(env), **overrides})


def test_the_deployed_configuration_is_valid() -> None:
    settings = make_settings(**deployed_overrides("production"))
    assert settings.media_s3_endpoint_url is None
    assert settings.media_access_key_id is None
    assert settings.safe_summary()["media_store"] == "amazon-s3"


@pytest.mark.parametrize(
    ("overrides", "message"),
    [
        ({"media_secret_access_key": None}, "go together"),
        ({"media_access_key_id": None}, "go together"),
        ({"media_bucket": "Campus_Crush"}, "valid S3 bucket name"),
        ({"media_bucket": "a..b"}, "valid S3 bucket name"),
        ({"media_bucket": "ab"}, "valid S3 bucket name"),
        ({"media_s3_endpoint_url": "localhost:9000"}, "scheme://host"),
        ({"media_s3_endpoint_url": "http://localhost:9000/"}, "scheme://host"),
        ({"media_max_upload_bytes": 100}, "greater than or equal"),
        ({"media_upload_url_ttl_seconds": 7200}, "less than or equal"),
        ({"media_worker": "threads"}, "embedded"),
    ],
)
def test_invalid_media_settings(overrides: dict[str, Any], message: str) -> None:
    with pytest.raises(ValidationError, match=message):
        make_settings(**overrides)


def test_empty_values_count_as_unset() -> None:
    settings = make_settings(
        media_s3_endpoint_url="", media_access_key_id="", media_secret_access_key=""
    )
    assert settings.media_s3_endpoint_url is None
    assert settings.media_access_key_id is None


def test_the_local_store_key_is_never_printed() -> None:
    settings = make_settings()
    assert TEST_S3_SECRET_KEY not in repr(settings)
    assert TEST_S3_SECRET_KEY not in str(settings.safe_summary())
    assert settings.media_secret_access_key is not None
    assert settings.media_secret_access_key.get_secret_value() == TEST_S3_SECRET_KEY
