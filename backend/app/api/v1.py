"""Version 1 of the public API. Every domain router is mounted under ``/v1``.

Breaking changes go into a new version prefix; additive changes (new optional
fields, new endpoints) stay in v1.
"""

from __future__ import annotations

from fastapi import APIRouter

API_V1_PREFIX = "/v1"


def build_v1_router() -> APIRouter:
    return APIRouter(prefix=API_V1_PREFIX)
