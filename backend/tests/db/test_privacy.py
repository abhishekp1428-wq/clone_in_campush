"""Private data is structurally separated from public profile data."""

from __future__ import annotations

import ast
from pathlib import Path

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from app.db.base import PRIVATE_SCHEMA
from app.db.models import OnboardingDraft, PrivateRedFlag, Profile, ProfilePrompt, ProfileSelection

APP_ROOT = Path(__file__).resolve().parents[2] / "app"

# The only application modules allowed to touch private data (red flags, drafts).
PRIVATE_MODEL_IMPORTERS = {
    "app/db/models/__init__.py",
    "app/modules/profiles/private_service.py",
    "app/modules/profiles/onboarding_service.py",
}


def test_private_tables_live_in_the_private_schema() -> None:
    assert PrivateRedFlag.__table__.schema == PRIVATE_SCHEMA
    assert OnboardingDraft.__table__.schema == PRIVATE_SCHEMA


def test_public_profile_tables_have_no_private_columns() -> None:
    forbidden = ("red_flag", "email", "password", "token")
    for model in (Profile, ProfilePrompt, ProfileSelection):
        for column in model.__table__.columns:
            assert not any(word in column.name for word in forbidden), (model, column.name)


def test_only_allowed_modules_import_private_models() -> None:
    offenders: list[str] = []
    for path in APP_ROOT.rglob("*.py"):
        relative = path.relative_to(APP_ROOT.parent).as_posix()
        tree = ast.parse(path.read_text(encoding="utf-8"))
        for node in ast.walk(tree):
            imported: list[str] = []
            if isinstance(node, ast.ImportFrom) and node.module:
                imported = [node.module] + [f"{node.module}.{alias.name}" for alias in node.names]
            elif isinstance(node, ast.Import):
                imported = [alias.name for alias in node.names]
            private_names = {"PrivateRedFlag", "OnboardingDraft"}
            touches_private = any(name.startswith("app.db.models.private") for name in imported)
            if isinstance(node, ast.ImportFrom) and node.module == "app.db.models":
                touches_private |= any(alias.name in private_names for alias in node.names)
            if touches_private and relative not in PRIVATE_MODEL_IMPORTERS:
                offenders.append(relative)
    assert offenders == [], f"private models imported outside the allow-list: {offenders}"


@pytest.mark.integration
async def test_public_schema_has_no_red_flag_columns(db_engine: AsyncEngine) -> None:
    async with db_engine.connect() as connection:
        columns = (
            await connection.execute(
                text(
                    "SELECT table_name, column_name FROM information_schema.columns "
                    "WHERE table_schema = 'public' AND column_name ILIKE '%red_flag%'"
                )
            )
        ).all()
    assert columns == []
