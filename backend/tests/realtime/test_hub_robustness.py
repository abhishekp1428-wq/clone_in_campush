"""The realtime hub keeps working through what used to stop it, and its limits
are per student rather than per socket."""

from __future__ import annotations

import uuid

from app.modules.realtime.hub import Connection, RealtimeHub
from app.modules.realtime.protocol import event
from tests.conftest import make_settings


def _hub() -> RealtimeHub:
    return RealtimeHub(make_settings())


def test_the_connection_limit_is_checked_and_taken_in_one_step() -> None:
    hub = _hub()
    student = uuid.uuid4()
    first = Connection(user_id=student, session_id=uuid.uuid4())
    second = Connection(user_id=student, session_id=uuid.uuid4())
    assert hub.try_add(first, limit=1)
    assert not hub.try_add(second, limit=1)
    assert hub.count(student) == 1


def test_a_students_sockets_share_one_rate() -> None:
    """Ten sockets used to mean ten times the frames, each a database round trip."""
    hub = _hub()
    student = uuid.uuid4()
    one, two = (Connection(user_id=student, session_id=uuid.uuid4()) for _ in range(2))
    hub.add(one)
    hub.add(two)
    assert hub.frames_of(student) is hub.frames_of(student)
    hub.frames_of(student).append(1.0)
    hub.remove(one)
    assert len(hub.frames_of(student)) == 1  # still theirs while a socket is open
    hub.remove(two)
    assert len(hub.frames_of(student)) == 0  # forgotten with the last one


def test_ready_is_the_first_thing_a_new_socket_receives() -> None:
    """RT-004: an event published between joining the hub and queueing ``ready``
    arrived first. The gateway now queues ``ready`` before joining."""
    hub = _hub()
    connection = Connection(user_id=uuid.uuid4(), session_id=uuid.uuid4())
    connection.send(event("ready"))
    assert hub.try_add(connection, limit=10)
    hub.deliver({"kind": "event", "users": [str(connection.user_id)], "event": event("match:new")})
    assert connection.outbound.get_nowait()["type"] == "ready"
    assert connection.outbound.get_nowait()["type"] == "match:new"
