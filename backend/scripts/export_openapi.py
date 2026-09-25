"""Writes the OpenAPI document to ``backend/openapi/openapi.json``.

The frontend generates its API types from this file (``npm run api:types`` in
``frontend/``). Run it after changing any route or schema::

    .venv\\Scripts\\python scripts\\export_openapi.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app.core.config import Settings  # noqa: E402
from app.main import create_app  # noqa: E402


def main() -> None:
    # Placeholder connection strings: generating the schema never connects.
    values: dict[str, Any] = {
        "app_env": "test",
        "database_url": "postgresql+asyncpg://schema:schema@localhost:5432/schema",
        "redis_url": "redis://localhost:6379/0",
        "auth_secret": "schema-generation-only-placeholder-0000",  # not a secret
        "field_encryption_keys": "s1:schema-generation-only-placeholder-00000000",
        "media_bucket": "campus-crush-media-schema",
        "google_client_id": "schema.apps.googleusercontent.com",
        "log_level": "WARNING",
    }
    settings = Settings(_env_file=None, **values)
    spec = create_app(settings).openapi()
    target = ROOT / "openapi" / "openapi.json"
    target.parent.mkdir(exist_ok=True)
    target.write_text(json.dumps(spec, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    print(f"wrote {target.relative_to(ROOT)} ({len(spec['paths'])} paths)")


if __name__ == "__main__":
    main()
