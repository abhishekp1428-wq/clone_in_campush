"""Plan state: the default plan, operator grants, expiry and revocation."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select, update

from app.db.models import AuditLog, Entitlement
from app.modules.likes import admin
from tests.auth.conftest import AuthHarness
from tests.discovery.conftest import make_student
from tests.likes.conftest import quota


async def email_of(auth: AuthHarness) -> str:
    email: str = (await auth.client.get("/v1/me")).json()["email"]
    return email


async def test_grants_expire_and_can_be_revoked(auth: AuthHarness) -> None:
    await make_student(auth)
    email = await email_of(auth)
    assert (await quota(auth))["planId"] == "free"

    message = await admin.grant(
        auth.db, email=email, plan_id="crush_plus_monthly", days=30, note="pilot"
    )
    assert "Crush+" in message
    assert (await quota(auth))["planId"] == "crush_plus_monthly"
    shown = await admin.show(auth.db, email=email)
    assert "Crush+, 15 swaps left, refills" in shown

    # Expired: back to Free on its own.
    await auth.db.execute(
        update(Entitlement).values(
            valid_from=datetime.now(UTC) - timedelta(days=31),
            valid_until=datetime.now(UTC) - timedelta(seconds=1),
        )
    )
    await auth.db.commit()
    assert (await quota(auth))["planId"] == "free"

    await admin.grant(auth.db, email=email, plan_id="crush_weekly", days=7, note=None)
    assert (await quota(auth))["planId"] == "crush_weekly"
    assert "1 grant(s) revoked" in await admin.revoke(auth.db, email=email)
    assert (await quota(auth))["planId"] == "free"
    actions = (await auth.db.scalars(select(AuditLog.action).order_by(AuditLog.created_at))).all()
    assert [a for a in actions if a.startswith("plan.")] == [
        "plan.granted",
        "plan.granted",
        "plan.revoked",
    ]


@pytest.mark.parametrize(
    ("changes", "message"),
    [
        ({"email": "nobody@example.edu"}, "no account"),
        ({"plan_id": "free"}, "isn't a paid plan"),
        ({"plan_id": "platinum"}, "isn't a paid plan"),
        ({"days": 0}, "days must be"),
        ({"days": 400}, "days must be"),
    ],
)
async def test_grants_are_checked(
    auth: AuthHarness, changes: dict[str, object], message: str
) -> None:
    await make_student(auth)
    values: dict[str, object] = {
        "email": await email_of(auth),
        "plan_id": "crush_weekly",
        "days": 7,
        "note": None,
    }
    values.update(changes)
    with pytest.raises(admin.PlanAdminError, match=message):
        await admin.grant(auth.db, **values)  # type: ignore[arg-type]


def test_the_cli_takes_plan_commands() -> None:
    """The operator commands parse (the functions they call are tested above)."""
    from app.cli import _parser

    grant = _parser().parse_args(
        ["plans", "grant", "--email", "a@example.edu", "--plan", "crush_weekly", "--days", "7"]
    )
    assert (grant.group, grant.command, grant.plan, grant.days) == (
        "plans",
        "grant",
        "crush_weekly",
        7,
    )
    for command in ("revoke", "show"):
        parsed = _parser().parse_args(["plans", command, "--email", "a@example.edu"])
        assert parsed.command == command
