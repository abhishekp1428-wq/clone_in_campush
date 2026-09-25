"""The app presents plans from frontend/src/config/plans.ts (the landing page and
Help show them to people who aren't signed in). The server's ``plans`` table
decides every quota. This keeps the two from drifting apart."""

from __future__ import annotations

import re
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Plan

CATALOGUE = Path(__file__).resolve().parents[3] / "frontend" / "src" / "config" / "plans.ts"
_ENTRY = re.compile(
    r'id: "(?P<id>[a-z_]+)",\s*name: "(?P<name>[^"]+)",\s*price: "(?P<price>[^"]+)",'
    r'\s*quota: "(?P<quota>[^"]+)",.*?likes: (?P<likes>\d+),\s*period: "(?P<period>week|month)"',
    re.S,
)


def app_plans() -> dict[str, dict[str, str]]:
    source = CATALOGUE.read_text(encoding="utf-8")
    block = source[source.index("export const PLANS") : source.index("export const PLAN_IDS")]
    return {m["id"]: m.groupdict() for m in _ENTRY.finditer(block)}


async def test_the_apps_plans_match_the_servers(db_session: AsyncSession) -> None:
    shown = app_plans()
    stored = {plan.id: plan for plan in (await db_session.scalars(select(Plan))).all()}
    assert set(shown) == set(stored)
    for plan_id, plan in stored.items():
        entry = shown[plan_id]
        rupees = plan.price_paise // 100
        assert entry["name"] == plan.name
        assert int(entry["likes"]) == plan.likes_per_period
        assert entry["period"] == plan.period.value
        assert entry["quota"] == f"{plan.likes_per_period} likes / {plan.period.value}"
        expected_price = "₹0" if rupees == 0 else f"₹{rupees} / {plan.period.value}"
        assert entry["price"] == expected_price
