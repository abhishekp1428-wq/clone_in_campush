"""Object storage (Amazon S3; RustFS on a developer's machine).

The bucket is private: Block Public Access on, no public objects. Browsers
never get credentials. They get two kinds of short-lived signed requests:

* a presigned **POST** for one upload, whose policy pins the exact key, the
  Content-Type and the exact size, and expires after
  ``MEDIA_UPLOAD_URL_TTL_SECONDS``;
* presigned **GET** URLs for viewing processed photos, valid for
  ``MEDIA_VIEW_URL_TTL_SECONDS``.

In AWS the API reaches S3 with its task role (no keys). Locally it uses the
docker compose store's keys (``MEDIA_ACCESS_KEY_ID``), which config refuses in
staging and production.
"""

from __future__ import annotations

import asyncio
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import TYPE_CHECKING, Any

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError

from app.core.config import Settings
from app.core.logging import get_logger

if TYPE_CHECKING:
    from mypy_boto3_s3 import S3Client

log = get_logger(__name__)

_MISSING = {"404", "NoSuchKey", "NotFound"}
_DELETE_BATCH = 1000  # the DeleteObjects maximum


class ObjectStorageError(Exception):
    """The store couldn't be reached or refused the request."""


@dataclass(frozen=True)
class PresignedPost:
    url: str
    fields: dict[str, str]
    expires_at: datetime


@dataclass(frozen=True)
class StoredObject:
    size: int
    content_type: str | None


def _error_code(exc: ClientError) -> str:
    return str(exc.response.get("Error", {}).get("Code", ""))


class ObjectStorage:
    def __init__(self, settings: Settings, client: S3Client | None = None) -> None:
        self.bucket = settings.media_bucket
        if client is not None:
            self.client = client
            return
        secret = settings.media_secret_access_key
        self.client = boto3.client(
            "s3",
            region_name=settings.media_region,
            endpoint_url=settings.media_s3_endpoint_url,
            aws_access_key_id=settings.media_access_key_id,
            aws_secret_access_key=secret.get_secret_value() if secret else None,
            config=Config(
                signature_version="s3v4",
                # Local stores serve every bucket from one host; S3 uses virtual hosts.
                s3={"addressing_style": "path" if settings.media_s3_endpoint_url else "virtual"},
                retries={"max_attempts": 3, "mode": "standard"},
                connect_timeout=5,
                read_timeout=30,
            ),
        )

    async def _call(self, operation: str, fn: Any, *args: Any, **kwargs: Any) -> Any:
        try:
            return await asyncio.to_thread(fn, *args, **kwargs)
        except (ClientError, BotoCoreError) as exc:
            log.error("storage_failed", operation=operation, error_type=type(exc).__name__)
            raise ObjectStorageError(operation) from exc

    async def presigned_post(
        self, key: str, content_type: str, size: int, expires_in: int
    ) -> PresignedPost:
        """An upload form for exactly one object: this key, this type, this size."""
        expires_at = datetime.now(UTC) + timedelta(seconds=expires_in)
        post = await self._call(
            "presign_post",
            self.client.generate_presigned_post,
            self.bucket,
            key,
            Fields={"Content-Type": content_type},
            Conditions=[
                {"Content-Type": content_type},
                ["content-length-range", size, size],
            ],
            ExpiresIn=expires_in,
        )
        return PresignedPost(
            url=str(post["url"]),
            fields={str(k): str(v) for k, v in post["fields"].items()},
            expires_at=expires_at,
        )

    def view_url(self, key: str, expires_in: int) -> str:
        """A presigned GET URL. Signing is local (no network call)."""
        url: str = self.client.generate_presigned_url(
            "get_object", Params={"Bucket": self.bucket, "Key": key}, ExpiresIn=expires_in
        )
        return url

    async def head(self, key: str) -> StoredObject | None:
        def _head() -> StoredObject | None:
            try:
                response = self.client.head_object(Bucket=self.bucket, Key=key)
            except ClientError as exc:
                if _error_code(exc) in _MISSING:
                    return None
                raise
            return StoredObject(
                size=int(response["ContentLength"]), content_type=response.get("ContentType")
            )

        result: StoredObject | None = await self._call("head", _head)
        return result

    async def read(self, key: str, max_bytes: int) -> bytes | None:
        """The object's bytes, or None if it doesn't exist. Reads at most
        ``max_bytes + 1`` bytes so an oversized object can be recognised
        without holding all of it."""

        def _read() -> bytes | None:
            try:
                response = self.client.get_object(Bucket=self.bucket, Key=key)
            except ClientError as exc:
                if _error_code(exc) in _MISSING:
                    return None
                raise
            body = response["Body"]
            try:
                data: bytes = body.read(max_bytes + 1)
            finally:
                body.close()
            return data

        result: bytes | None = await self._call("read", _read)
        return result

    async def write(self, key: str, data: bytes, content_type: str, cache_control: str) -> None:
        await self._call(
            "write",
            self.client.put_object,
            Bucket=self.bucket,
            Key=key,
            Body=data,
            ContentType=content_type,
            CacheControl=cache_control,
        )

    async def delete(self, keys: Sequence[str]) -> None:
        """Deletes the objects (missing ones are fine: deleting is idempotent)."""
        unique = list(dict.fromkeys(keys))
        for start in range(0, len(unique), _DELETE_BATCH):
            batch = unique[start : start + _DELETE_BATCH]
            response = await self._call(
                "delete",
                self.client.delete_objects,
                Bucket=self.bucket,
                Delete={"Objects": [{"Key": key} for key in batch], "Quiet": True},
            )
            errors = response.get("Errors") or []
            if errors:
                log.error("storage_delete_incomplete", failed=len(errors))
                raise ObjectStorageError("delete")

    async def configure_local_bucket(self, allowed_origins: Sequence[str]) -> None:
        """Creates the bucket with the settings production gets from infrastructure
        (MW-022): browser uploads from the app's origins only, and uploads that were
        never processed expire after a day. For local and test stores only."""

        def _configure() -> None:
            try:
                self.client.create_bucket(Bucket=self.bucket)
            except ClientError as exc:
                if _error_code(exc) not in {"BucketAlreadyOwnedByYou", "BucketAlreadyExists"}:
                    raise
            if allowed_origins:
                self.client.put_bucket_cors(
                    Bucket=self.bucket,
                    CORSConfiguration={
                        "CORSRules": [
                            {
                                "AllowedOrigins": list(allowed_origins),
                                "AllowedMethods": ["POST", "GET"],
                                "AllowedHeaders": ["*"],
                                "MaxAgeSeconds": 600,
                            }
                        ]
                    },
                )
            self.client.put_bucket_lifecycle_configuration(
                Bucket=self.bucket,
                LifecycleConfiguration={
                    "Rules": [
                        {
                            "ID": "expire-unprocessed-uploads",
                            "Filter": {"Prefix": "uploads/"},
                            "Status": "Enabled",
                            "Expiration": {"Days": 1},
                        }
                    ]
                },
            )

        await self._call("configure_bucket", _configure)
