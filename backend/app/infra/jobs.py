"""The housekeeping jobs every deployment runs (see ``housekeeping.py``)."""

from __future__ import annotations

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.crypto import FieldCipher
from app.db.database import Database
from app.infra.housekeeping import Housekeeper, Job
from app.infra.storage import ObjectStorage

HOUR = 3600


def build_housekeeper(database: Database, settings: Settings) -> Housekeeper:
    # Imported here, so infra never depends on the feature modules at import time.
    from app.modules.activities.service import end_idle_job
    from app.modules.admin.service import prune_sessions as prune_admin_sessions
    from app.modules.auth.otp import prune_challenges
    from app.modules.auth.sessions import prune_sessions
    from app.modules.campus.service import expire_posts
    from app.modules.idcheck.service import expire_stale
    from app.modules.notifications.service import prune as prune_notifications
    from app.modules.payments import service as payments
    from app.modules.payments.razorpay import RazorpayGateway
    from app.modules.rooms.invitations import expire_job

    storage = ObjectStorage(settings)
    cipher = FieldCipher(settings.field_keyring)

    async def expire_id_cards(db: AsyncSession) -> int:
        return await expire_stale(db, storage)

    async def end_idle_games(db: AsyncSession) -> int:
        # A ready game is revealed, which reads its sealed answers.
        return await end_idle_job(db, cipher)

    jobs = [
        # Invitations expire after 24 hours; both members hear about it.
        Job(name="expire_invitations", interval_seconds=60, run=expire_job),
        # A game nobody touched for two weeks is ended (it doesn't count as played).
        Job(name="end_idle_games", interval_seconds=HOUR, run=end_idle_games),
        # Campus posts last a day; their photos go to the media sweep.
        Job(name="expire_campus_posts", interval_seconds=300, run=expire_posts),
        # What is only kept for a while (see each function for how long and why).
        Job(name="prune_sessions", interval_seconds=HOUR, run=prune_sessions),
        Job(name="prune_admin_sessions", interval_seconds=HOUR, run=prune_admin_sessions),
        Job(name="prune_sign_in_codes", interval_seconds=HOUR, run=prune_challenges),
        Job(name="prune_notifications", interval_seconds=6 * HOUR, run=prune_notifications),
        # An ID card nobody decided is let go after 30 days, photo and all.
        Job(name="expire_id_cards", interval_seconds=HOUR, run=expire_id_cards),
    ]
    if not settings.razorpay_simulate_local:
        gateway = RazorpayGateway(settings)

        async def reconcile_payments(db: AsyncSession) -> int:
            return await payments.reconcile(db, gateway)

        # Orders paid at Razorpay that neither the app nor the webhook confirmed.
        jobs.append(Job(name="reconcile_payments", interval_seconds=900, run=reconcile_payments))
    return Housekeeper(database, jobs)
