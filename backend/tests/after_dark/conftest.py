"""After dark tests: two real students in a Duo, with the switch on or off."""

from __future__ import annotations

from tests.auth.conftest import (
    AuthHarness,
    auth,  # noqa: F401 (re-exported pytest fixture)
)
from tests.chat.conftest import client_of
from tests.duos.conftest import Pair


async def switch(
    harness: AuthHarness, pair: Pair, *, a: bool | None = None, b: bool | None = None
) -> None:
    """Sets each named member's own After dark switch through the API."""
    for member, on in ((pair.a, a), (pair.b, b)):
        if on is None:
            continue
        async with client_of(harness, member) as client:
            response = await client.put(f"/v1/duos/{pair.duo_id}/after-dark", json={"on": on})
            assert response.status_code == 200, response.text


async def both_on(harness: AuthHarness, pair: Pair) -> None:
    await switch(harness, pair, a=True, b=True)
