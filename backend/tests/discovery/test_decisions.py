"""Passing, undo (the last pass only, once), blocks and reports."""

from __future__ import annotations

import pytest
from sqlalchemy import func, select

from app.core.rate_limit import Limit
from app.db.enums import MatchStatus
from app.db.models import AuditLog, Like, Match, Pass, Report
from app.modules.moderation import reports as moderation_reports
from tests.auth.conftest import AuthHarness
from tests.discovery.conftest import (
    act_as,
    feed_ids,
    like_directly,
    make_student,
    match_directly,
    whole_deck,
)


async def pass_on(auth: AuthHarness, public_id: str) -> int:
    response = await auth.client.post("/v1/discovery/passes", json={"profileId": public_id})
    return response.status_code


async def undo(auth: AuthHarness) -> tuple[int, dict[str, object]]:
    response = await auth.client.delete("/v1/discovery/passes/last")
    return response.status_code, response.json()


async def report(auth: AuthHarness, public_id: str, **extra: object) -> int:
    body = {"subjectType": "profile", "subjectId": public_id, "reason": "harassment", **extra}
    return (await auth.client.post("/v1/reports", json=body)).status_code


async def test_passing(auth: AuthHarness) -> None:
    other = await make_student(auth)
    liked = await make_student(auth)
    viewer = await make_student(auth)
    assert await pass_on(auth, other.public_id) == 204
    assert await pass_on(auth, other.public_id) == 204  # harmless twice
    rows = await auth.db.scalar(
        select(func.count()).select_from(Pass).where(Pass.from_user_id == viewer.user_id)
    )
    assert rows == 1
    await like_directly(auth, viewer, liked)
    conflict = await auth.client.post("/v1/discovery/passes", json={"profileId": liked.public_id})
    assert conflict.status_code == 409
    assert conflict.json()["code"] == "already_liked"
    unknown = "0192f5c0-0000-7000-8000-000000000000"
    assert await pass_on(auth, unknown) == 404
    assert await pass_on(auth, viewer.public_id) == 404  # not yourself


async def test_undo_brings_back_the_last_pass_once(auth: AuthHarness) -> None:
    first = await make_student(auth)
    second = await make_student(auth)
    await make_student(auth)
    assert (await undo(auth))[0] == 409  # nothing yet

    assert await pass_on(auth, first.public_id) == 204
    assert await pass_on(auth, second.public_id) == 204
    status, card = await undo(auth)
    assert status == 200
    assert card["profile"]["id"] == second.public_id  # type: ignore[index]
    assert second.public_id in await whole_deck(auth)
    status, body = await undo(auth)  # only the last decision, and only once
    assert (status, body["code"]) == (409, "nothing_to_undo")
    assert first.public_id not in await whole_deck(auth)


async def test_a_later_decision_ends_the_undo(auth: AuthHarness) -> None:
    passed = await make_student(auth)
    other = await make_student(auth)
    await make_student(auth)

    assert await pass_on(auth, passed.public_id) == 204
    assert await report(auth, passed.public_id) == 204  # reporting them
    assert (await undo(auth))[0] == 409

    assert await pass_on(auth, other.public_id) == 204
    assert (
        await auth.client.post("/v1/blocks", json={"profileId": other.public_id})
    ).status_code == 204
    assert (await undo(auth))[0] == 409  # blocking them


async def test_blocking(auth: AuthHarness) -> None:
    other = await make_student(auth)
    viewer = await make_student(auth)
    await match_directly(auth, viewer, other)
    block = await auth.client.post("/v1/blocks", json={"profileId": other.public_id})
    assert block.status_code == 204
    assert (
        await auth.client.post("/v1/blocks", json={"profileId": other.public_id})
    ).status_code == 204
    match = await auth.db.scalar(select(Match))
    assert match is not None
    assert match.status is MatchStatus.ENDED  # a block ends the match

    listed = (await auth.client.get("/v1/blocks")).json()["items"]
    assert [(b["profileId"], b["username"]) for b in listed] == [(other.public_id, other.username)]
    assert listed[0]["photoUrl"].startswith("http")
    act_as(auth, other)
    assert (await auth.client.get("/v1/blocks")).json()["items"] == []  # theirs is empty
    assert (await auth.client.get(f"/v1/discovery/profiles/{viewer.public_id}")).status_code == 404
    act_as(auth, viewer)
    assert (
        await auth.client.post("/v1/blocks", json={"profileId": viewer.public_id})
    ).status_code == 422
    audit = await auth.db.scalar(
        select(func.count()).select_from(AuditLog).where(AuditLog.action == "safety.blocked")
    )
    assert audit == 1


async def test_unblocking_brings_them_back_as_someone_new(auth: AuthHarness) -> None:
    other = await make_student(auth)
    viewer = await make_student(auth)
    assert await pass_on(auth, other.public_id) == 204
    await auth.client.post("/v1/blocks", json={"profileId": other.public_id})
    assert (await auth.client.delete(f"/v1/blocks/{other.public_id}")).status_code == 204
    assert (await auth.client.delete(f"/v1/blocks/{other.public_id}")).status_code == 204
    assert await feed_ids(auth) == [other.public_id]  # the pass was forgotten
    passes = await auth.db.scalar(
        select(func.count()).select_from(Pass).where(Pass.from_user_id == viewer.user_id)
    )
    likes = await auth.db.scalar(
        select(func.count()).select_from(Like).where(Like.from_user_id == viewer.user_id)
    )
    assert (passes, likes) == (0, 0)
    # Only the blocker can undo their block.
    await auth.client.post("/v1/blocks", json={"profileId": other.public_id})
    act_as(auth, other)
    await auth.client.delete(f"/v1/blocks/{viewer.public_id}")
    assert viewer.public_id not in await whole_deck(auth)


async def test_reporting(auth: AuthHarness) -> None:
    reported = await make_student(auth)
    bystander = await make_student(auth)
    reporter = await make_student(auth)
    detail = "Asked for my number three times after I said no."
    assert await report(auth, reported.public_id, detail=detail) == 204
    assert await report(auth, reported.public_id, reason="other") == 204  # no duplicate
    stored = (await auth.db.scalars(select(Report))).all()
    assert len(stored) == 1
    assert stored[0].reason.value == "harassment"
    assert stored[0].detail == detail
    assert stored[0].subject_user_id == reported.user_id
    assert reported.public_id not in await whole_deck(auth)
    act_as(auth, bystander)
    assert reported.public_id in await whole_deck(auth)
    act_as(auth, reporter)

    for bad in (
        {"reason": "i_dont_like_them"},
        {"detail": "x" * 301},
        {"subjectType": "confession"},  # removed with the feature: no longer a subject
    ):
        body = {"subjectType": "profile", "subjectId": reported.public_id, "reason": "other", **bad}
        assert (await auth.client.post("/v1/reports", json=body)).status_code == 422
    assert await report(auth, reporter.public_id) == 422  # not yourself
    audit = (
        await auth.db.scalars(select(AuditLog).where(AuditLog.action == "safety.reported"))
    ).all()
    assert [row.details for row in audit] == [{"reason": "harassment"}]  # never what they wrote


async def test_reports_are_rate_limited(auth: AuthHarness, monkeypatch: pytest.MonkeyPatch) -> None:
    targets = [await make_student(auth) for _ in range(2)]
    await make_student(auth)
    monkeypatch.setattr(moderation_reports, "REPORTS_PER_DAY", Limit("report", 1, 86_400))
    assert await report(auth, targets[0].public_id) == 204
    limited = await auth.client.post(
        "/v1/reports",
        json={"subjectType": "profile", "subjectId": targets[1].public_id, "reason": "other"},
    )
    assert limited.status_code == 429
    assert int(limited.headers["Retry-After"]) > 0
