"""Duo tests: real students (made through the API) who match by liking each other."""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from typing import Any

import httpx

from app.modules.likes import admin as plan_admin
from tests.auth.conftest import (
    AuthHarness,
    auth,  # noqa: F401 (re-exported pytest fixture)
)
from tests.discovery.conftest import Student, act_as, make_student
from tests.profiles.conftest import new_email


@dataclass
class Member:
    student: Student
    email: str


@dataclass
class Pair:
    a: Member
    b: Member
    duo_id: str


async def new_member(harness: AuthHarness) -> Member:
    email = new_email()
    return Member(student=await make_student(harness, email=email), email=email)


async def like(harness: AuthHarness, target: Student) -> dict[str, Any]:
    response = await harness.client.post(
        "/v1/likes",
        json={"profileId": target.public_id},
        headers={"Idempotency-Key": uuid.uuid4().hex},
    )
    assert response.status_code == 200, response.text
    body: dict[str, Any] = response.json()
    return body


async def matched_pair(harness: AuthHarness, *, plan: str | None = "crush_plus_monthly") -> Pair:
    """A likes B, then B likes A back: the match (and its Duo) is made by B's like.

    Both land on an unlimited plan by default, so a test about chat, rooms or
    activities isn't also a test of the free tier's message and use limits —
    those have their own tests in tests/likes/test_allowances.py. Pass
    ``plan=None`` for a pair on Free.
    """
    a, b = await new_member(harness), await new_member(harness)
    act_as(harness, a.student)
    assert (await like(harness, b.student))["outcome"] == "liked"
    act_as(harness, b.student)
    result = await like(harness, a.student)
    assert result["outcome"] == "matched", result
    if plan is not None:
        for member in (a, b):
            await plan_admin.grant(harness.db, email=member.email, plan_id=plan, days=30, note=None)
        await harness.db.commit()
    return Pair(a=a, b=b, duo_id=result["matchId"])


def as_member(harness: AuthHarness, member: Member) -> None:
    act_as(harness, member.student)


async def get_duo(harness: AuthHarness, duo_id: str) -> httpx.Response:
    return await harness.client.get(f"/v1/duos/{duo_id}")


async def match_ids(harness: AuthHarness) -> list[str]:
    response = await harness.client.get("/v1/matches")
    assert response.status_code == 200, response.text
    return [item["matchId"] for item in response.json()["items"]]
