"""Every outbox handler, registered in one place.

The API (``OUTBOX_WORKER=embedded``) and the worker process (``python -m
app.worker``) both deliver events, and an event whose topic has no handler is
marked dispatched and dropped. Two lists kept by hand drift apart: the worker's
lacked the purchase receipt, so a deployment running it would have lost every
receipt email. Both call this instead.
"""

from __future__ import annotations

from typing import TYPE_CHECKING

from redis.asyncio import Redis

from app.core.crypto import FieldCipher
from app.db.database import Database
from app.infra.email import EmailSender
from app.infra.outbox import OutboxDispatcher
from app.infra.storage import ObjectStorage

if TYPE_CHECKING:
    from app.modules.faces.matcher import FaceMatcher


def register_handlers(
    dispatcher: OutboxDispatcher,
    *,
    database: Database,
    redis: Redis,
    cipher: FieldCipher,
    email_sender: EmailSender,
    storage: ObjectStorage,
    faces: FaceMatcher,
) -> None:
    # Imported inside, so infra never depends on the feature modules at import time.
    from app.modules.faces import references as face_references
    from app.modules.notifications import service as notifications
    from app.modules.payments import receipts
    from app.modules.realtime import publisher as realtime_publisher

    # Committed changes students hear about live (match:new, duo:ended, evictions).
    realtime_publisher.register(dispatcher, redis, database, cipher)
    # The purchase confirmation email, sent once a payment's grant commits.
    receipts.register(dispatcher, database, email_sender)
    # "Someone new on campus", written after a sign-up commits.
    notifications.register(dispatcher, database)
    # A new live check face: the photos already on the profile are checked against it.
    face_references.register(dispatcher, database, storage, cipher, faces)
