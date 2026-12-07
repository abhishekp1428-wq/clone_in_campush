"""Listen & Music module tests: Epidemic Sound proxy, licensing boundaries, and WS room sync."""

from __future__ import annotations

import json
from typing import Any

import httpx
import pytest
from sqlalchemy.ext.asyncio import AsyncEngine

from app.core.errors import AppError
from app.modules.listen import provider
from tests.auth.conftest import (
    AuthHarness,
    CapturingSender,
    open_harness,
)
from tests.auth.conftest import (
    auth as auth_fixture,
)
from tests.conftest import TEST_ORIGIN, deployed_overrides, make_settings
from tests.profiles.conftest import new_email, verified_student
from tests.realtime.conftest import connect as ws_connect

pytestmark = pytest.mark.integration

FAKE_EPIDEMIC_KEY = "epidemic_live_test_secret_never_expose_in_client_999"
TRACK_ID = "369bc4a2-4850-37a5-b5c0-dfa683ffa1c3"
SECOND_TRACK_ID = "e02d7910-2a01-32c2-8344-b4a50922c9fa"
auth = auth_fixture


def _epidemic_transport(calls: list[dict[str, Any]]) -> httpx.MockTransport:
    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(
            {
                "url": str(request.url),
                "auth": request.headers.get("authorization"),
                "partner_user": request.headers.get("x-partner-user-id"),
            }
        )
        if request.url.path == "/v0/tracks/search":
            return httpx.Response(
                200,
                json={
                    "tracks": [
                        {
                            "id": TRACK_ID,
                            "title": "Into the Unknown",
                            "mainArtists": ["Jon Björk"],
                            "featuredArtists": [],
                            "length": 104,
                            "bpm": 92,
                            "isPreviewOnly": True,
                            "genres": [{"id": "adventure", "name": "Adventure"}],
                            "images": {
                                "M": "https://cdn.epidemicsound.com/cover-m.jpg",
                            },
                        },
                        {
                            "id": SECOND_TRACK_ID,
                            "title": "Lonely Guitarist",
                            "mainArtists": ["Bireli Snow"],
                            "featuredArtists": [],
                            "length": 62,
                            "bpm": 120,
                            "isPreviewOnly": True,
                            "genres": [{"id": "blues", "name": "Modern Blues"}],
                            "images": {
                                "S": "https://cdn.epidemicsound.com/cover-s.jpg",
                            },
                        },
                    ]
                },
            )
        if request.url.path == f"/v0/tracks/{TRACK_ID}/stream":
            return httpx.Response(
                200,
                json={
                    "url": "https://pdn.epidemicsound.com/hls/test/stream.m3u8?Signature=abc",
                    "expires": "2027-01-01T00:00:00Z",
                },
            )
        return httpx.Response(404, json={"message": "not found"})

    return httpx.MockTransport(handler)


@pytest.fixture
def patched_epidemic(monkeypatch: pytest.MonkeyPatch) -> list[dict[str, Any]]:
    calls: list[dict[str, Any]] = []
    monkeypatch.setattr(provider, "DEFAULT_TRANSPORT", _epidemic_transport(calls))
    return calls


def _peer_harness(base: AuthHarness, client: httpx.AsyncClient) -> AuthHarness:
    client.headers["Origin"] = TEST_ORIGIN
    mail = base.app.state.otp_service.sender
    assert isinstance(mail, CapturingSender)
    return AuthHarness(app=base.app, client=client, mail=mail, db=base.db)


def test_deployed_environment_refuses_unlicensed_public_streaming() -> None:
    cfg = make_settings(
        **deployed_overrides("production"),
        epidemic_sound_api_key=FAKE_EPIDEMIC_KEY,
    )
    with pytest.raises(AppError) as exc_info:
        provider.ensure_music_allowed(cfg)
    assert exc_info.value.status == 403
    assert exc_info.value.code == "music_license_required"


async def test_missing_api_key_returns_503_without_fake_tracks(auth: AuthHarness) -> None:
    await verified_student(auth, new_email())
    res = await auth.client.get("/v1/listen/tracks/search", params={"q": "chill"})
    assert res.status_code == 503
    assert res.json()["code"] == "music_not_configured"


async def test_solo_search_and_stream_keep_secret_backend_only(
    db_engine: AsyncEngine, patched_epidemic: list[dict[str, Any]]
) -> None:
    async for harness in open_harness(db_engine, epidemic_sound_api_key=FAKE_EPIDEMIC_KEY):
        user_id = (await verified_student(harness, new_email()))["user"]["id"]

        search = await harness.client.get("/v1/listen/tracks/search", params={"q": "lofi"})
        assert search.status_code == 200
        body = search.json()
        assert body["localPrototypeOnly"] is True
        assert len(body["tracks"]) == 2
        assert body["tracks"][0]["title"] == "Into the Unknown"
        assert body["tracks"][0]["artist"] == "Jon Björk"
        assert body["tracks"][0]["artworkUrl"] == "https://cdn.epidemicsound.com/cover-m.jpg"
        assert body["tracks"][0]["durationMs"] == 104000
        assert FAKE_EPIDEMIC_KEY not in json.dumps(body)

        # Second identical search hits Valkey cache instead of spending API quota.
        search2 = await harness.client.get("/v1/listen/tracks/search", params={"q": "lofi"})
        assert search2.status_code == 200
        assert len(patched_epidemic) == 1
        assert patched_epidemic[0]["auth"] == f"Bearer {FAKE_EPIDEMIC_KEY}"
        assert patched_epidemic[0]["partner_user"] == str(user_id)

        stream1 = await harness.client.get(f"/v1/listen/tracks/{TRACK_ID}/stream")
        assert stream1.status_code == 200
        sbody = stream1.json()
        assert sbody["url"].startswith("https://pdn.epidemicsound.com/hls/")
        assert FAKE_EPIDEMIC_KEY not in json.dumps(sbody)

        # Stream preview URL is also cached so listeners share 1 stream call.
        stream2 = await harness.client.get(f"/v1/listen/tracks/{TRACK_ID}/stream")
        assert stream2.status_code == 200
        assert len(patched_epidemic) == 2


async def test_listen_together_permissions_sync_and_leave(
    db_engine: AsyncEngine, patched_epidemic: list[dict[str, Any]]
) -> None:
    async for host_auth in open_harness(db_engine, epidemic_sound_api_key=FAKE_EPIDEMIC_KEY):
        transport = httpx.ASGITransport(app=host_auth.app)
        async with (
            httpx.AsyncClient(transport=transport, base_url="http://testserver") as guest_client,
            httpx.AsyncClient(transport=transport, base_url="http://testserver") as outsider_client,
        ):
            guest_auth = _peer_harness(host_auth, guest_client)
            outsider_auth = _peer_harness(host_auth, outsider_client)

            host_id = (await verified_student(host_auth, new_email()))["user"]["id"]
            guest_id = (await verified_student(guest_auth, new_email()))["user"]["id"]
            await verified_student(outsider_auth, new_email())

            # Search first to populate verified real track metadata in Redis
            search_res = await host_auth.client.get(
                "/v1/listen/tracks/search", params={"q": "chill"}
            )
            assert search_res.status_code == 200

            created = await host_auth.client.post("/v1/listen/rooms", json={"trackId": TRACK_ID})
            assert created.status_code == 201
            room = created.json()
            room_id = room["roomId"]
            room_code = room["roomCode"]
            assert len(room["participants"]) == 1
            assert room["hostUserId"] == str(host_id)
            assert room["controllerUserId"] == str(host_id)
            assert room["track"]["id"] == TRACK_ID

            # Guest joins using room code
            joined = await guest_client.post("/v1/listen/rooms/join", json={"roomCode": room_code})
            assert joined.status_code == 200
            jroom = joined.json()
            assert len(jroom["participants"]) == 2

            # Outsider cannot read or command room
            assert (await outsider_client.get(f"/v1/listen/rooms/{room_id}")).status_code == 403
            assert (
                await outsider_client.post(
                    f"/v1/listen/rooms/{room_id}/command",
                    json={"action": "play"},
                )
            ).status_code == 403

            # Non-controller listener cannot play/pause/seek
            blocked_play = await guest_client.post(
                f"/v1/listen/rooms/{room_id}/command",
                json={"action": "play"},
            )
            assert blocked_play.status_code == 403
            assert blocked_play.json()["code"] == "not_playback_controller"

            # Host plays, seeks, pauses
            played = (
                await host_auth.client.post(
                    f"/v1/listen/rooms/{room_id}/command",
                    json={"action": "play", "positionMs": 5000},
                )
            ).json()
            assert played["playback"]["playing"] is True
            assert played["playback"]["positionMs"] == 5000

            seeked = (
                await host_auth.client.post(
                    f"/v1/listen/rooms/{room_id}/command",
                    json={"action": "seek", "positionMs": 25000},
                )
            ).json()
            assert seeked["playback"]["positionMs"] == 25000
            assert seeked["playback"]["playing"] is True

            paused = (
                await host_auth.client.post(
                    f"/v1/listen/rooms/{room_id}/command",
                    json={"action": "pause", "positionMs": 26000},
                )
            ).json()
            assert paused["playback"]["playing"] is False
            assert paused["playback"]["positionMs"] == 26000

            # Host transfers control to guest -> guest can now change track, host blocked
            transferred = (
                await host_auth.client.post(
                    f"/v1/listen/rooms/{room_id}/controller",
                    json={"controllerUserId": str(guest_id)},
                )
            ).json()
            assert transferred["controllerUserId"] == str(guest_id)
            assert (
                await host_auth.client.post(
                    f"/v1/listen/rooms/{room_id}/command",
                    json={"action": "play"},
                )
            ).status_code == 403
            switched = (
                await guest_client.post(
                    f"/v1/listen/rooms/{room_id}/command",
                    json={"action": "set_track", "trackId": SECOND_TRACK_ID},
                )
            ).json()
            assert switched["track"]["id"] == SECOND_TRACK_ID
            assert switched["playback"]["playing"] is True

            # Host leaves -> guest promoted to host & cleanup on final leave
            assert (
                await host_auth.client.post(f"/v1/listen/rooms/{room_id}/leave")
            ).status_code == 204
            after_host_left = (await guest_client.get(f"/v1/listen/rooms/{room_id}")).json()
            assert after_host_left["hostUserId"] == str(guest_id)
            assert len(after_host_left["participants"]) == 1

            assert (await guest_client.post(f"/v1/listen/rooms/{room_id}/leave")).status_code == 204
            assert (await guest_client.get(f"/v1/listen/rooms/{room_id}")).status_code == 404


async def test_realtime_disconnect_and_reconnect_updates_room_presence(
    db_engine: AsyncEngine, patched_epidemic: list[dict[str, Any]]
) -> None:
    async for alice_auth in open_harness(db_engine, epidemic_sound_api_key=FAKE_EPIDEMIC_KEY):
        app = alice_auth.app
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as bob_http:
            bob_auth = _peer_harness(alice_auth, bob_http)
            await verified_student(alice_auth, new_email())
            await verified_student(bob_auth, new_email())

            search_res = await alice_auth.client.get(
                "/v1/listen/tracks/search", params={"q": "chill"}
            )
            assert search_res.status_code == 200
            room = (
                await alice_auth.client.post("/v1/listen/rooms", json={"trackId": TRACK_ID})
            ).json()
            room_id = room["roomId"]
            bob_room = (
                await bob_http.post("/v1/listen/rooms/join", json={"roomCode": room["roomCode"]})
            ).json()
            assert len(bob_room["participants"]) == 2

            async with ws_connect(app, alice_auth.client.cookies) as alice_ws:
                await alice_ws.send(type="listen:enter", roomId=room_id)
                first = await alice_ws.next("listen:room:updated")
                assert first["room"]["roomId"] == room_id

                async with ws_connect(app, bob_http.cookies) as bob_ws:
                    await bob_ws.send(type="listen:enter", roomId=room_id)
                    b_ev = await bob_ws.next("listen:room:updated")
                    assert b_ev["room"]["roomId"] == room_id

                    # Host plays -> Bob receives instant push
                    await alice_auth.client.post(
                        f"/v1/listen/rooms/{room_id}/command",
                        json={"action": "play", "positionMs": 4200},
                    )
                    synced = await bob_ws.next("listen:room:updated")
                    assert synced["room"]["playback"]["playing"] is True
                    assert synced["room"]["playback"]["positionMs"] == 4200

                # Bob socket disconnected -> Alice gets disconnect presence update
                while True:
                    ev = await alice_ws.next("listen:room:updated")
                    if any(not p["connected"] for p in ev["room"]["participants"]):
                        break

                # Bob reconnects -> Alice gets connected=True again
                async with ws_connect(app, bob_http.cookies) as bob_ws2:
                    await bob_ws2.send(type="listen:enter", roomId=room_id)
                    while True:
                        ev = await alice_ws.next("listen:room:updated")
                        if all(p["connected"] for p in ev["room"]["participants"]):
                            break
