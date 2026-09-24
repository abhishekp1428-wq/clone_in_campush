"""Writes the OpenAPI document to ``backend/openapi/openapi.json``.

The frontend generates its API types from this file (``npm run api:types`` in
``frontend/``). Run it after changing any route or schema::

    .venv\\Scripts\\python scripts\\export_openapi.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app.core.config import Settings  # noqa: E402
from app.main import create_app  # noqa: E402


def main() -> None:
    # Placeholder connection strings: generating the schema never connects.
    settings = Settings(
        _env_file=None,
        app_env="test",
        database_url="postgresql+asyncpg://schema:schema@localhost:5432/schema",
        redis_url="redis://localhost:6379/0",
        log_level="WARNING",
    )
    spec = create_app(settings).openapi()
    target = ROOT / "openapi" / "openapi.json"
    target.parent.mkdir(exist_ok=True)
    target.write_text(json.dumps(spec, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    print(f"wrote {target.relative_to(ROOT)} ({len(spec['paths'])} paths)")


if __name__ == "__main__":
    main()
