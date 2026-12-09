"""The app presents plans from frontend/src/config/plans.ts (the landing page and
Help show them to people who aren't signed in). The server's ``plans`` table
decides every allowance. This keeps the two from drifting apart.

Only **active** plans are compared: a retired plan stays in the table so old
entitlements still resolve, but the app must not offer it.
"""

from __future__ import annotations

import re
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Plan, SwapPack

CATALOGUE = Path(__file__).resolve().parents[3] / "frontend" / "src" / "config" / "plans.ts"
_NUMBER = r"(?:\d+|null)"
_ENTRY = re.compile(
    r'id: "(?P<id>[a-z_]+)",\s*name: "(?P<name>[^"]+)",\s*price: "(?P<price>[^"]+)",'
    rf'\s*quota: "(?P<quota>[^"]+)",.*?likes: (?P<likes>{_NUMBER}),'
    rf"\s*messages: (?P<messages>{_NUMBER}),"
    rf'\s*featureUses: (?P<feature_uses>{_NUMBER}),\s*period: "(?P<period>week|month)"',
    re.S,
)


def _count(raw: str) -> int | None:
    """``null`` in the catalogue is unlimited, which is NULL in the table."""
    return None if raw == "null" else int(raw)


def app_plans() -> dict[str, dict[str, str]]:
    source = CATALOGUE.read_text(encoding="utf-8")
    block = source[source.index("export const PLANS") : source.index("export const PLAN_IDS")]
    return {m["id"]: m.groupdict() for m in _ENTRY.finditer(block)}


async def test_the_apps_plans_match_the_servers(db_session: AsyncSession) -> None:
    shown = app_plans()
    stored = {
        plan.id: plan
        for plan in (await db_session.scalars(select(Plan).where(Plan.is_active.is_(True)))).all()
    }
    assert set(shown) == set(stored)
    for plan_id, plan in stored.items():
        entry = shown[plan_id]
        rupees = plan.price_paise // 100
        assert entry["name"] == plan.name
        assert _count(entry["likes"]) == plan.likes_per_period
        assert _count(entry["messages"]) == plan.message_allowance
        assert _count(entry["feature_uses"]) == plan.feature_use_allowance
        assert entry["period"] == plan.period.value
        if plan.likes_per_period is None:
            expected_quota = "Unlimited"
        elif plan.likes_refill:
            # Crush+ bills monthly but refills weekly, and the card says so.
            window = "week" if plan.quota_period_days == 7 else plan.period.value
            expected_quota = f"{plan.likes_per_period} swaps / {window}"
        else:  # Free: once per student, so no "per week"
            expected_quota = f"{plan.likes_per_period} swaps to start"
        assert entry["quota"] == expected_quota
        expected_price = "₹0" if rupees == 0 else f"₹{rupees} / {plan.period.value}"
        assert entry["price"] == expected_price


async def test_a_retired_plan_is_not_offered(db_session: AsyncSession) -> None:
    """crush_plus_weekly undercut Crush at ₹49/week, so it is inactive. It stays
    in the table for any entitlement that still names it, and the app hides it."""
    retired = await db_session.get(Plan, "crush_plus_weekly")
    assert retired is not None
    assert retired.is_active is False
    assert "crush_plus_weekly" not in app_plans()


_PACK = re.compile(r'\{ swaps: (?P<swaps>\d+), price: "₹(?P<rupees>\d+)" \}')


async def test_the_pages_list_the_servers_swap_packs(db_session: AsyncSession) -> None:
    """Terms and Refunds list the packs from SWAP_PACKS; the server sells from its table."""
    source = CATALOGUE.read_text(encoding="utf-8")
    block = source[source.index("export const SWAP_PACKS") :]
    block = block[: block.index("];")]
    shown = [(int(m["swaps"]), int(m["rupees"]) * 100) for m in _PACK.finditer(block)]
    stored = [
        (pack.swaps, pack.price_paise)
        for pack in (
            await db_session.scalars(
                select(SwapPack).where(SwapPack.is_active.is_(True)).order_by(SwapPack.sort_order)
            )
        ).all()
    ]
    assert shown == stored
    assert shown  # an empty list would pass the comparison above on an empty table
