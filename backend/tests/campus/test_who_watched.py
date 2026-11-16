"""Who watched a story.

The author asking "who saw this?" is the strongest pull a story has. The rule
it follows is the one the like count already follows: only the author sees
anything, and a viewer is never told they were counted.

Names are the paid line. The count is not: a student on Free is told the true
number and not the names, which is a real answer rather than a withheld one.
"""

from __future__ import annotations

from typing import Any

import pytest

from app.modules.likes import admin as plan_admin
from tests.auth.conftest import AuthHarness
from tests.campus.conftest import Student, act_as, make_student, post_photo

pytestmark = pytest.mark.integration


async def _watch(auth: AuthHarness, post_id: str) -> Any:
    return await auth.client.put(f"/v1/campus/posts/{post_id}/view")


async def _viewers(auth: AuthHarness, post_id: str) -> Any:
    return await auth.client.get(f"/v1/campus/posts/{post_id}/viewers")


async def _pay(auth: AuthHarness, student: Student) -> None:
    from sqlalchemy import select

    from app.db.models import User

    email = await auth.db.scalar(select(User.email).where(User.id == student.user_id))
    assert email is not None
    await plan_admin.grant(auth.db, email=email, plan_id="crush_weekly", days=7, note=None)
    await auth.db.commit()


async def test_the_author_is_told_how_many_watched(auth: AuthHarness) -> None:
    author = await make_student(auth, name="Ishaan Rao")
    post = await post_photo(auth)
    for name in ("Meera Joshi", "Dev Sharma"):
        await make_student(auth, name=name)
        assert (await _watch(auth, post["id"])).status_code == 204

    act_as(auth, author)
    seen = await _viewers(auth, post["id"])
    assert seen.status_code == 200, seen.text
    assert seen.json()["total"] == 2


async def test_watching_twice_counts_once(auth: AuthHarness) -> None:
    author = await make_student(auth, name="Ishaan Rao")
    post = await post_photo(auth)
    await make_student(auth, name="Meera Joshi")
    for _ in range(3):
        assert (await _watch(auth, post["id"])).status_code == 204

    act_as(auth, author)
    assert (await _viewers(auth, post["id"])).json()["total"] == 1


async def test_looking_at_your_own_is_not_an_audience(auth: AuthHarness) -> None:
    author = await make_student(auth, name="Ishaan Rao")
    post = await post_photo(auth)
    assert (await _watch(auth, post["id"])).status_code == 204
    act_as(auth, author)
    assert (await _viewers(auth, post["id"])).json()["total"] == 0


async def test_free_is_told_the_number_and_not_the_names(auth: AuthHarness) -> None:
    author = await make_student(auth, name="Ishaan Rao")
    post = await post_photo(auth)
    await make_student(auth, name="Meera Joshi")
    await _watch(auth, post["id"])

    act_as(auth, author)
    body = (await _viewers(auth, post["id"])).json()
    assert body["total"] == 1
    assert body["people"] == []
    # Said plainly, so the screen offers the upgrade rather than looking broken.
    assert body["namesShown"] is False


async def test_a_paid_plan_sees_who(auth: AuthHarness) -> None:
    author = await make_student(auth, name="Ishaan Rao")
    post = await post_photo(auth)
    await make_student(auth, name="Meera Joshi")
    await _watch(auth, post["id"])

    await _pay(auth, author)
    act_as(auth, author)
    body = (await _viewers(auth, post["id"])).json()
    assert body["namesShown"] is True
    assert [person["name"] for person in body["people"]] == ["Meera Joshi"]


async def test_nobody_else_sees_who_watched(auth: AuthHarness) -> None:
    """The same rule the like count follows: it is the author's, or nobody's."""
    await make_student(auth, name="Ishaan Rao")
    post = await post_photo(auth)
    watcher = await make_student(auth, name="Meera Joshi")
    await _watch(auth, post["id"])

    act_as(auth, watcher)
    refused = await _viewers(auth, post["id"])
    assert refused.status_code == 404, refused.text


async def test_a_viewer_is_never_told_they_were_counted(auth: AuthHarness) -> None:
    await make_student(auth, name="Ishaan Rao")
    post = await post_photo(auth)
    watcher = await make_student(auth, name="Meera Joshi")
    before = (await auth.client.get("/v1/notifications")).json()["items"]
    await _watch(auth, post["id"])

    act_as(auth, watcher)
    after = (await auth.client.get("/v1/notifications")).json()["items"]
    assert after == before


async def test_somebody_who_blocked_the_author_is_not_in_the_audience(auth: AuthHarness) -> None:
    """A block means those two cannot reach each other anywhere in the app, and
    a name and a face in this sheet is reaching. Out of the number too: four
    names under "5 people watched" reads as the screen being broken."""
    author = await make_student(auth, name="Ishaan Rao")
    post = await post_photo(auth)
    watcher = await make_student(auth, name="Meera Joshi")
    assert (await _watch(auth, post["id"])).status_code == 204
    await make_student(auth, name="Dev Sharma")
    assert (await _watch(auth, post["id"])).status_code == 204

    act_as(auth, watcher)
    blocked = await auth.client.post("/v1/blocks", json={"profileId": author.public_id})
    assert blocked.status_code == 204, blocked.text

    await _pay(auth, author)
    act_as(auth, author)
    body = (await _viewers(auth, post["id"])).json()
    assert body["total"] == 1
    assert [person["name"] for person in body["people"]] == ["Dev Sharma"]


async def test_somebody_the_author_blocked_is_not_in_it_either(auth: AuthHarness) -> None:
    """The rule is symmetric: whoever did the blocking, they are not an audience."""
    author = await make_student(auth, name="Ishaan Rao")
    post = await post_photo(auth)
    watcher = await make_student(auth, name="Meera Joshi")
    assert (await _watch(auth, post["id"])).status_code == 204

    await _pay(auth, author)
    act_as(auth, author)
    blocked = await auth.client.post("/v1/blocks", json={"profileId": watcher.public_id})
    assert blocked.status_code == 204, blocked.text

    body = (await _viewers(auth, post["id"])).json()
    assert body["total"] == 0
    assert body["people"] == []
