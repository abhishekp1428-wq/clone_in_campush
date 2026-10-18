"""Operator commands for colleges and domains."""

from __future__ import annotations

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app import cli
from app.db.models import AuditLog, CollegeDomain
from app.modules.colleges import admin
from tests.conftest import (
    TEST_AUTH_SECRET,
    TEST_FIELD_KEYS,
    TEST_MEDIA_BUCKET,
    TEST_REDIS_URL,
)

pytestmark = pytest.mark.integration


async def test_add_a_college_and_its_domains(db_session: AsyncSession) -> None:
    college = await admin.add_college(
        db_session, slug="iiitm-gwalior", name="IIITM Gwalior", city="Gwalior"
    )
    await admin.add_domain(
        db_session, slug="iiitm-gwalior", domain=" IIITM.ac.in. ", allow_google_sign_in=True
    )

    [listing] = [
        item for item in await admin.list_colleges(db_session) if item.college.id == college.id
    ]
    assert [(d.domain, d.allow_google_sign_in) for d in listing.domains] == [("iiitm.ac.in", True)]
    actions = set((await db_session.scalars(select(AuditLog.action))).all())
    assert {"college.created", "college.domain_added"} <= actions


@pytest.mark.parametrize(
    "domain",
    ["gmail.com", "Outlook.com", "not a domain", "example", "@example.edu", "a..b.edu", "x.y.1"],
)
async def test_bad_or_public_domains_are_refused(db_session: AsyncSession, domain: str) -> None:
    await admin.add_college(db_session, slug="some-college", name="Some College", city="Gwalior")
    with pytest.raises(admin.CollegeAdminError):
        await admin.add_domain(
            db_session, slug="some-college", domain=domain, allow_google_sign_in=False
        )


async def test_a_domain_belongs_to_one_college(db_session: AsyncSession) -> None:
    await admin.add_college(db_session, slug="first", name="First College", city="Gwalior")
    await admin.add_college(db_session, slug="second", name="Second College", city="Gwalior")
    await admin.add_domain(
        db_session, slug="first", domain="shared.edu", allow_google_sign_in=False
    )
    with pytest.raises(admin.CollegeAdminError, match="already belongs"):
        await admin.add_domain(
            db_session, slug="second", domain="shared.edu", allow_google_sign_in=False
        )


@pytest.mark.parametrize("slug", ["Upper", "has space", "-leading", "trailing-", "a--b", ""])
async def test_slugs_are_validated(db_session: AsyncSession, slug: str) -> None:
    with pytest.raises(admin.CollegeAdminError):
        await admin.add_college(db_session, slug=slug, name="Some College", city="Gwalior")


async def test_duplicate_slugs_and_unknown_colleges_are_refused(db_session: AsyncSession) -> None:
    await admin.add_college(db_session, slug="dup", name="Dup College", city="Gwalior")
    with pytest.raises(admin.CollegeAdminError, match="already exists"):
        await admin.add_college(db_session, slug="dup", name="Dup College", city="Gwalior")
    with pytest.raises(admin.CollegeAdminError, match="no college"):
        await admin.add_domain(
            db_session, slug="missing", domain="x.edu", allow_google_sign_in=False
        )


async def test_switching_colleges_domains_and_google(db_session: AsyncSession) -> None:
    await admin.add_college(db_session, slug="toggle", name="Toggle College", city="Gwalior")
    await admin.add_domain(
        db_session, slug="toggle", domain="toggle.edu", allow_google_sign_in=False
    )

    college = await admin.set_college_active(db_session, slug="toggle", active=False)
    assert college.is_active is False
    domain = await admin.set_domain_active(db_session, domain="toggle.edu", active=False)
    assert domain.is_active is False
    domain = await admin.set_domain_google(db_session, domain="TOGGLE.edu", allow=True)
    assert domain.allow_google_sign_in is True
    stored = await db_session.scalar(
        select(CollegeDomain).where(CollegeDomain.domain == "toggle.edu")
    )
    assert stored is not None
    assert stored.allow_google_sign_in is True


async def test_the_cli_runs_commands_and_reports_refusals(
    db_session: AsyncSession,  # empties the tables afterwards
    migrated_database: str,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    # The CLI builds its own Settings from the environment, so every required
    # variable has to be here: the suite deliberately clears them so a
    # developer's .env can never decide whether a test passes.
    monkeypatch.setenv("APP_ENV", "test")
    monkeypatch.setenv("DATABASE_URL", migrated_database)
    monkeypatch.setenv("REDIS_URL", TEST_REDIS_URL)
    monkeypatch.setenv("AUTH_SECRET", TEST_AUTH_SECRET)
    monkeypatch.setenv("FIELD_ENCRYPTION_KEYS", TEST_FIELD_KEYS)
    monkeypatch.setenv("MEDIA_BUCKET", TEST_MEDIA_BUCKET)
    monkeypatch.setenv("MEDIA_REGION", "us-east-1")
    monkeypatch.setenv("CORS_ALLOWED_ORIGINS", "http://localhost:5173")

    add = ["colleges", "add", "--slug", "cli-college", "--name", "CLI College", "--city", "Gwalior"]
    assert await cli.main(add) == 0
    assert (
        await cli.main(
            ["colleges", "add-domain", "--slug", "cli-college", "--domain", "cli.edu", "--google"]
        )
        == 0
    )
    assert await cli.main(["colleges", "domain-deactivate", "--domain", "cli.edu"]) == 0
    assert await cli.main(["colleges", "list"]) == 0
    listing = capsys.readouterr().out
    assert "cli-college  CLI College (Gwalior)  [active]" in listing
    assert "@cli.edu  [INACTIVE, google]" in listing

    code = await cli.main(
        ["colleges", "add-domain", "--slug", "cli-college", "--domain", "gmail.com"]
    )
    assert code == 1
    assert "public email provider" in capsys.readouterr().err
