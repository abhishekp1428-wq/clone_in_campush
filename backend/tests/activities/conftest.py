"""Activity tests: two real students in a Duo, each with their own client."""

from __future__ import annotations

import uuid
from typing import Any

import httpx

from tests.auth.conftest import (
    auth,  # noqa: F401 (re-exported pytest fixture)
)


def runs_url(duo_id: str, run_id: str | None = None, action: str | None = None) -> str:
    url = f"/v1/duos/{duo_id}/activity-runs"
    if run_id:
        url += f"/{run_id}"
    if action:
        url += f"/{action}"
    return url


async def start(client: httpx.AsyncClient, duo_id: str, kind: str) -> dict[str, Any]:
    response = await client.post(runs_url(duo_id), json={"kind": kind})
    assert response.status_code in (200, 201), response.text
    body: dict[str, Any] = response.json()
    return body


async def send_answer(
    client: httpx.AsyncClient,
    duo_id: str,
    run_id: str,
    round_key: str,
    answer: dict[str, Any],
    command_id: str | None = None,
) -> httpx.Response:
    return await client.post(
        runs_url(duo_id, run_id, "answers"),
        json={
            "clientCommandId": command_id or uuid.uuid4().hex,
            "roundKey": round_key,
            "answer": answer,
        },
    )


async def answered(
    client: httpx.AsyncClient,
    duo_id: str,
    run_id: str,
    round_key: str,
    answer: dict[str, Any],
) -> dict[str, Any]:
    response = await send_answer(client, duo_id, run_id, round_key, answer)
    assert response.status_code == 201, response.text
    body: dict[str, Any] = response.json()
    return body


async def run_of(client: httpx.AsyncClient, duo_id: str, run_id: str) -> dict[str, Any]:
    response = await client.get(runs_url(duo_id, run_id))
    assert response.status_code == 200, response.text
    body: dict[str, Any] = response.json()
    return body


async def reveal(client: httpx.AsyncClient, duo_id: str, run_id: str) -> httpx.Response:
    return await client.post(runs_url(duo_id, run_id, "reveal"))


def text(value: str) -> dict[str, Any]:
    return {"type": "text", "text": value}


def choice(value: int) -> dict[str, Any]:
    return {"type": "choice", "choice": value}


def guess(value: int) -> dict[str, Any]:
    return {"type": "guess", "guess": value}


def move(at: int) -> dict[str, Any]:
    return {"type": "move", "at": at}


def word_pick(choice: int) -> dict[str, Any]:
    return {"type": "word_pick", "choice": choice}


def letter(value: str) -> dict[str, Any]:
    return {"type": "letter", "letter": value}


def sketch(strokes: list[list[list[int]]]) -> dict[str, Any]:
    return {
        "type": "sketch",
        "strokes": [{"points": points} for points in strokes],
    }


def word_guess(value: str) -> dict[str, Any]:
    return {"type": "word_guess", "text": value}
