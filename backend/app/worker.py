"""The background workers as their own process: photo processing, outbox delivery
and housekeeping (invitations expiring).

    python -m app.worker

Use it when the API runs with ``MEDIA_WORKER=external`` or ``OUTBOX_WORKER=external``
(a separate ECS service, scaled on its own). It runs both workers (several
processes can: jobs and events are each claimed once), reads the same
configuration as the API and stops cleanly on SIGTERM/SIGINT: the photo or event
in progress finishes first.
"""

from __future__ import annotations

import asyncio
import signal
import sys
from contextlib import suppress

from app.core.config import load_settings
from app.core.crypto import FieldCipher
from app.core.logging import configure_logging
from app.db.database import Database
from app.infra.email import build_email_sender
from app.infra.handlers import register_handlers
from app.infra.jobs import build_housekeeper
from app.infra.outbox import OutboxDispatcher
from app.infra.redis import RedisProvider
from app.infra.storage import ObjectStorage
from app.modules.faces.matcher import build_face_matcher
from app.modules.media.moderation import build_moderation_provider
from app.modules.media.worker import MediaProcessor, check_video_support


async def main() -> int:
    settings = load_settings()
    configure_logging(
        level=settings.log_level,
        fmt=settings.effective_log_format,
        app_name=f"{settings.app_name}-worker",
        environment=settings.app_env.value,
    )
    check_video_support(settings)
    database = Database(settings)
    storage = ObjectStorage(settings)
    faces = build_face_matcher(settings)
    processor = MediaProcessor(
        database, storage, build_moderation_provider(settings), settings, faces
    )
    redis = RedisProvider(settings)
    dispatcher = OutboxDispatcher(database)
    # The same handlers the API registers: events for students are published to
    # every API instance through Valkey, and receipts and notices are written here.
    register_handlers(
        dispatcher,
        database=database,
        redis=redis.client,
        cipher=FieldCipher(settings.field_keyring),
        email_sender=build_email_sender(settings),
        storage=storage,
        faces=faces,
    )

    housekeeper = build_housekeeper(database, settings)

    def stop() -> None:
        processor.stop()
        dispatcher.stop()
        housekeeper.stop()

    loop = asyncio.get_running_loop()
    for signum in (signal.SIGTERM, signal.SIGINT):
        # Not on Windows, where Ctrl+C ends the run instead.
        with suppress(NotImplementedError, RuntimeError):
            loop.add_signal_handler(signum, stop)
    try:
        await asyncio.gather(processor.run(), dispatcher.run(), housekeeper.run())
    finally:
        await redis.close()
        await database.dispose()
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
