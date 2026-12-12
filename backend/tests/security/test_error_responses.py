"""The HTTP boundary: what a failed request writes to the log and sends back.

A 500 carries the request id in the response and in the log line, and the
exception's text in neither. A 422 says which field and why, never what was
sent. The access line names the endpoint, not whose record it was.
"""

from __future__ import annotations

import uuid
from typing import Annotated, Literal

import pytest
from fastapi import APIRouter, FastAPI
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.exc import DBAPIError

from app.main import create_app
from tests.conftest import deployed_overrides, make_settings, running_app
from tests.security.conftest import capture

ANSWER = "Zebra-crossing-secret-answer-7f3a"
EMAIL = "riya.k-secret@mitsgwl.ac.in"
HANDLE = "riya-secret-handle"


class _OrigError(Exception):
    """What asyncpg raises: PostgreSQL's message, DETAIL line and all."""

    sqlstate = "23505"


class _CanceledError(Exception):
    """PostgreSQL cancelled a statement that ran past statement_timeout."""

    sqlstate = "57014"


class _LockNotAvailableError(Exception):
    """PostgreSQL stopped waiting for a lock (lock_timeout)."""

    sqlstate = "55P03"


class _ConnectionClosedError(Exception):
    """The connection went (a transaction left idle past its limit is closed)."""


class _Text(BaseModel):
    type: Literal["text"]
    text: str = Field(max_length=5)


class _Choice(BaseModel):
    type: Literal["choice"]
    choice: int


class _Answer(BaseModel):
    answer: Annotated[_Text | _Choice, Field(discriminator="type")]
    nickname: str = "x"

    @field_validator("nickname")
    @classmethod
    def _known(cls, value: str) -> str:
        if value != "x":
            # A validator that quotes its input: the mistake the handler guards against.
            raise ValueError(f"{value} is not a nickname we know")
        return value

    motto: str = "ok"
    tags: list[str] = Field(default_factory=list)

    @field_validator("motto")
    @classmethod
    def _plain(cls, value: str) -> str:
        if value != "ok":
            # Quotes part of it, lowercased: not a verbatim copy of what was sent.
            raise ValueError(f"'{value.strip().lower()[5:20]}' is too much")
        return value

    @field_validator("tags")
    @classmethod
    def _known_tags(cls, value: list[str]) -> list[str]:
        if value:
            # Quotes one item of a list.
            raise ValueError(f"we don't know the tag {value[-1]}")
        return value


def _app(level: str = "DEBUG", **overrides: object) -> FastAPI:
    app = create_app(make_settings(log_level=level, **overrides))
    router = APIRouter(prefix="/v1/_security")

    @router.get("/boom")
    async def boom() -> None:
        raise RuntimeError(f"could not seal {ANSWER} for {EMAIL}")

    @router.get("/database")
    async def database() -> None:
        raise DBAPIError(
            "INSERT INTO users (email) VALUES ($1)",
            {"email": EMAIL},
            _OrigError(
                f"duplicate key value violates unique constraint DETAIL: Key (email)=({EMAIL})"
            ),
        )

    @router.get("/gave-up/{why}")
    async def gave_up(why: str) -> None:
        if why == "connection":
            raise DBAPIError(
                "SELECT 1",
                {},
                _ConnectionClosedError("connection is closed"),
                connection_invalidated=True,
            )
        orig = (
            _CanceledError(f"canceling statement for {EMAIL}")
            if why == "statement"
            else _LockNotAvailableError()
        )
        raise DBAPIError("SELECT 1", {"email": EMAIL}, orig)

    @router.post("/answers")
    async def answers(body: _Answer) -> dict[str, str]:
        return {"ok": "yes"}

    @router.get("/items/{item_id}")
    async def item(item_id: str) -> dict[str, str]:
        return {"ok": "yes"}

    app.include_router(router)
    return app


@pytest.mark.parametrize("environment", ["test", "production"])
async def test_a_500_carries_the_request_id_and_never_the_exception(
    capsys: pytest.CaptureFixture[str], environment: str
) -> None:
    deployed = environment == "production"
    overrides = deployed_overrides("production") if deployed else {}
    level = "INFO" if deployed else "DEBUG"  # a server never runs at DEBUG
    async with running_app(app=_app(level, **overrides)) as (_, client):
        logs = capture(capsys, environment=environment, level=level)
        response = await client.get(
            "/v1/_security/boom", headers={"X-Request-ID": "req-500-abcdef"}
        )
    assert response.status_code == 500
    body = response.json()
    assert body == {
        "type": "urn:campus-crush:problem:internal_error",
        "title": "Something went wrong on our side.",
        "status": 500,
        "code": "internal_error",
        "requestId": "req-500-abcdef",
    }
    line = logs.event("unhandled_exception")
    for secret in (ANSWER, EMAIL):
        assert secret not in logs.text
        assert secret not in response.text
    assert line["request_id"] == "req-500-abcdef"
    assert line["error_type"] == "RuntimeError"
    assert line["path"] == "/v1/_security/boom"
    assert "in boom" in line["exception"]


async def test_a_database_fault_is_logged_by_sqlstate_not_by_its_text(
    capsys: pytest.CaptureFixture[str],
) -> None:
    """PostgreSQL's DETAIL quotes the row (``Key (email)=(…)``) and SQLAlchemy
    adds the statement and, outside staging and production, its parameters."""
    async with running_app(app=_app()) as (_, client):
        logs = capture(capsys)
        response = await client.get("/v1/_security/database")
    assert response.status_code == 500
    assert response.json()["code"] == "internal_error"
    line = logs.event("database_error")
    assert EMAIL not in logs.text
    assert "INSERT INTO users" not in logs.text
    assert EMAIL not in response.text
    assert line["sqlstate"] == "23505"
    assert line["error_type"] == "DBAPIError"


@pytest.mark.parametrize(
    ("why", "sqlstate"), [("statement", "57014"), ("lock", "55P03"), ("connection", None)]
)
async def test_the_database_giving_up_is_a_503_to_retry(
    capsys: pytest.CaptureFixture[str], why: str, sqlstate: str | None
) -> None:
    async with running_app(app=_app()) as (_, client):
        logs = capture(capsys)
        response = await client.get(f"/v1/_security/gave-up/{why}")
    assert response.status_code == 503
    assert response.json()["code"] == "server_busy"
    assert response.headers["retry-after"] == "2"
    assert logs.event("database_gave_up")["sqlstate"] == sqlstate
    assert EMAIL not in logs.text
    assert EMAIL not in response.text


async def test_a_422_names_the_field_and_never_echoes_the_value(
    capsys: pytest.CaptureFixture[str],
) -> None:
    async with running_app(app=_app()) as (_, client):
        logs = capture(capsys)
        bad_tag = await client.post(
            "/v1/_security/answers", json={"answer": {"type": f"tag {ANSWER}"}}
        )
        quoted = await client.post(
            "/v1/_security/answers",
            json={"answer": {"type": "choice", "choice": 1}, "nickname": f"nick {ANSWER}"},
        )
        too_long = await client.post(
            "/v1/_security/answers", json={"answer": {"type": "text", "text": f"x{ANSWER}"}}
        )
    for response in (bad_tag, quoted, too_long):
        assert response.status_code == 422
        body = response.json()
        assert body["code"] == "validation_failed"
        assert body["type"] == "urn:campus-crush:problem:validation_failed"
        assert ANSWER not in response.text
    assert set(bad_tag.json()["fields"]) == {"answer"}
    assert set(quoted.json()["fields"]) == {"nickname"}
    # A message built from the schema alone is still the helpful one.
    assert too_long.json()["fields"] == {
        "answer.text.text": "String should have at most 5 characters"
    }
    assert ANSWER not in logs.text


async def test_the_access_line_names_the_route_not_the_record(
    capsys: pytest.CaptureFixture[str],
) -> None:
    duo = str(uuid.uuid4())
    async with running_app(app=_app()) as (_, client):
        logs = capture(capsys)
        await client.get(f"/v1/_security/items/{HANDLE}?q=query-secret")
        refused = await client.get(f"/v1/duos/{duo}")  # a real route, signed out
        await client.get(f"/v1/no-such-thing/{HANDLE}")  # no such route
    assert refused.status_code == 401
    paths = [line["path"] for line in logs.events("http_request")]
    # A path no route matched can carry anything: it is not kept.
    assert paths == ["/v1/_security/items/{item_id}", "/v1/duos/{duo_id}", "<unmatched>"]
    for secret in (HANDLE, duo, "query-secret"):
        assert secret not in logs.text


async def test_a_validator_quoting_part_of_what_was_sent_is_not_shown(
    capsys: pytest.CaptureFixture[str],
) -> None:
    """Lowercased, stripped, cut or one item of a list: still an echo."""
    secret = "  Zebra-Crossing-Secret-Answer  "
    async with running_app(app=_app()) as (_, client):
        capture(capsys)
        transformed = await client.post(
            "/v1/_security/answers",
            json={"answer": {"type": "choice", "choice": 1}, "motto": secret},
        )
        listed = await client.post(
            "/v1/_security/answers",
            json={"answer": {"type": "choice", "choice": 1}, "tags": ["fine", "Kiwi-Lantern-91c2"]},
        )
    assert transformed.status_code == listed.status_code == 422
    assert "crossing" not in transformed.text.lower()
    assert transformed.json()["fields"] == {"motto": "Invalid value."}
    assert "kiwi-lantern" not in listed.text.lower()
    assert listed.json()["fields"] == {"tags": "Invalid value."}
