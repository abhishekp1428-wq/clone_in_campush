"""Operator plan grants (until payments exist, the only way to a paid plan).

Every grant and revocation is an ``entitlements`` row change plus an audit
entry. Grants never touch quota periods directly: the next like starts a
period on the new plan (see ``service.py``).
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.db.enums import EntitlementSource
from app.db.models import Entitlement, Plan, User
from app.modules.likes.service import effective_plan, quota


class PlanAdminError(Exception):
    """A request the operator should correct (unknown email or plan)."""


async def _user(db: AsyncSession, email: str) -> User:
    user = await db.scalar(select(User).where(User.email == email.strip().lower()))
    if user is None:
        raise PlanAdminError(f"no account for {email}")
    return user


async def grant(db: AsyncSession, *, email: str, plan_id: str, days: int, note: str | None) -> str:
    if not 1 <= days <= 366:
        raise PlanAdminError("days must be 1 to 366")
    user = await _user(db, email)
    plan = await db.get(Plan, plan_id)
    if plan is None or not plan.is_active or plan.is_default:
        raise PlanAdminError(f"{plan_id!r} isn't a paid plan")
    now = datetime.now(UTC)
    entitlement = Entitlement(
        user_id=user.id,
        plan_id=plan.id,
        source=EntitlementSource.ADMIN_GRANT,
        valid_from=now,
        valid_until=now + timedelta(days=days),
        note=(note or "")[:200] or None,
    )
    db.add(entitlement)
    await db.flush()
    record_audit(
        db,
        "plan.granted",
        target_type="user",
        target_id=user.id,
        details={"plan": plan.id, "days": days},
    )
    await db.commit()
    return f"{email}: {plan.name} until {entitlement.valid_until:%Y-%m-%d %H:%M} UTC"


async def revoke(db: AsyncSession, *, email: str) -> str:
    user = await _user(db, email)
    now = datetime.now(UTC)
    revoked = (
        await db.execute(
            update(Entitlement)
            .where(
                Entitlement.user_id == user.id,
                Entitlement.revoked_at.is_(None),
                Entitlement.valid_until > now,
            )
            .values(revoked_at=now)
            .returning(Entitlement.id)
        )
    ).all()
    record_audit(
        db, "plan.revoked", target_type="user", target_id=user.id, details={"count": len(revoked)}
    )
    await db.commit()
    return f"{email}: {len(revoked)} grant(s) revoked"


async def show(db: AsyncSession, *, email: str) -> str:
    user = await _user(db, email)
    now = datetime.now(UTC)
    plan = await effective_plan(db, user.id, now)
    current = await quota(db, user.id, now)
    if current.allowance is None:  # an unlimited plan has nothing to count down
        return f"{email}: {plan.name}, unlimited swaps"
    bonus = f" (including {current.bonus} bonus)" if current.bonus else ""
    refill = (
        f"refills {current.period_end:%Y-%m-%d %H:%M} UTC"
        if current.refills
        else "Free swaps don't refill"
    )
    return f"{email}: {plan.name}, {current.remaining} swaps left{bonus}, {refill}"
