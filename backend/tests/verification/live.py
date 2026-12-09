"""Passing the live check through the API, for tests that need a checked student.

Under the ``local_dev`` checker every photo passes, so this just walks the
steps: the photo looking straight at the camera, then one per move.
"""

from __future__ import annotations

import base64
from typing import Any

import httpx

START = "/v1/verification/liveness/sessions"


async def pass_live_check(client: httpx.AsyncClient) -> dict[str, Any]:
    """Starts a check and sends every step. Returns the server's last answer."""
    session = (await client.post(START)).json()
    answer: dict[str, Any] = {}
    for step in range(session["moves"] + 1):
        photo = base64.b64encode(f"local-{step}".encode()).decode()
        response = await client.post(
            f"{START}/{session['id']}/steps", json={"step": step, "photo": photo}
        )
        answer = response.json()
    return answer
