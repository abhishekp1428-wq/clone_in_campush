"""Application factory.

Run locally with::

    uvicorn app.main:create_app --factory --reload

``create_app`` reads and validates the configuration, configures logging, wires
middleware, error handlers and routers, and owns the lifespan of the database
and Redis connection pools (closed on shutdown for a graceful exit).
"""

from __future__ import annotations

import asyncio
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager, suppress

from fastapi import FastAPI
from starlette.middleware.cors import CORSMiddleware

from app.api.v1 import build_v1_router
from app.core.config import Settings, load_settings
from app.core.crypto import FieldCipher
from app.core.errors import install_error_handlers
from app.core.logging import configure_logging, get_logger
from app.core.middleware import (
    BodySizeLimitMiddleware,
    NulGuardMiddleware,
    RequestContextMiddleware,
    SecurityHeadersMiddleware,
)
from app.core.rate_limit import RateLimiter
from app.core.request_context import REQUEST_ID_HEADER
from app.db.database import Database
from app.infra.email import build_email_sender
from app.infra.handlers import register_handlers
from app.infra.housekeeping import Housekeeper
from app.infra.jobs import build_housekeeper
from app.infra.outbox import OutboxDispatcher
from app.infra.redis import RedisProvider
from app.infra.storage import ObjectStorage
from app.modules.auth.google import GoogleTokenVerifier
from app.modules.auth.otp import OtpService
from app.modules.faces.matcher import build_face_matcher
from app.modules.health.router import router as health_router
from app.modules.idcheck.reader import build_card_reader
from app.modules.media.moderation import build_moderation_provider
from app.modules.media.service import MediaUrls
from app.modules.media.worker import MediaProcessor, check_video_support
from app.modules.payments.razorpay import RazorpayGateway
from app.modules.realtime.hub import RealtimeHub
from app.modules.verification.providers import FaceChallengeChecker, build_liveness_checker

log = get_logger(__name__)

DOCS_URL = "/docs"
WORKER_STOP_SECONDS = 20.0
REDOC_URL = "/redoc"
OPENAPI_URL = "/openapi.json"


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or load_settings()
    configure_logging(
        level=settings.log_level,
        fmt=settings.effective_log_format,
        app_name=settings.app_name,
        environment=settings.app_env.value,
    )

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncGenerator[None]:
        app.state.db = Database(settings)
        app.state.redis = RedisProvider(settings)
        app.state.rate_limiter = RateLimiter(app.state.redis.client)
        app.state.email_sender = build_email_sender(settings)
        app.state.otp_service = OtpService(settings, app.state.rate_limiter, app.state.email_sender)
        app.state.google_verifier = (
            GoogleTokenVerifier(settings.google_client_id) if settings.google_client_id else None
        )
        app.state.liveness_checker = build_liveness_checker(settings)
        if isinstance(app.state.liveness_checker, FaceChallengeChecker):
            # The face model loads once, before the first student needs it.
            await asyncio.to_thread(app.state.liveness_checker.warm)
        app.state.payment_gateway = RazorpayGateway(settings)
        app.state.field_cipher = FieldCipher(settings.field_keyring)
        app.state.card_reader = build_card_reader(settings)
        # One face matcher, shared by the live check (which makes references)
        # and the photo worker (which compares profile photos with them).
        app.state.face_matcher = build_face_matcher(settings)
        app.state.media_storage = ObjectStorage(settings)
        app.state.media_urls = MediaUrls(
            app.state.media_storage, app.state.redis.client, settings.media_view_url_ttl_seconds
        )
        app.state.media_processor = MediaProcessor(
            app.state.db,
            app.state.media_storage,
            build_moderation_provider(settings),
            settings,
            app.state.face_matcher,
        )
        app.state.outbox = OutboxDispatcher(app.state.db)
        register_handlers(
            app.state.outbox,
            database=app.state.db,
            redis=app.state.redis.client,
            cipher=app.state.field_cipher,
            email_sender=app.state.email_sender,
            storage=app.state.media_storage,
            faces=app.state.face_matcher,
        )
        app.state.realtime = RealtimeHub(settings)
        await app.state.realtime.start()
        app.state.housekeeper = build_housekeeper(app.state.db, settings)
        workers: list[
            tuple[asyncio.Task[None], MediaProcessor | OutboxDispatcher | Housekeeper]
        ] = []
        if settings.media_worker == "embedded":
            # This process is the one that will transcode, so it is the one
            # that has to be able to.
            check_video_support(settings)
            processor = app.state.media_processor
            workers.append((asyncio.create_task(processor.run()), processor))
        if settings.outbox_worker == "embedded":
            dispatcher = app.state.outbox
            workers.append((asyncio.create_task(dispatcher.run()), dispatcher))
            # Its jobs emit outbox events, so they run where those are delivered.
            housekeeper = app.state.housekeeper
            workers.append((asyncio.create_task(housekeeper.run()), housekeeper))
        log.info("startup", **settings.safe_summary())
        try:
            yield
        finally:
            log.info("shutdown_started")
            # Open sockets close first (1001: the app reconnects to another instance).
            await app.state.realtime.stop()
            # Let a photo or event in progress finish; its job is retried if it can't.
            for _task, runner in workers:
                runner.stop()
            for task, _runner in workers:
                try:
                    await asyncio.wait_for(task, WORKER_STOP_SECONDS)
                except TimeoutError:
                    task.cancel()
                    with suppress(asyncio.CancelledError):
                        await task
            if isinstance(app.state.liveness_checker, FaceChallengeChecker):
                app.state.liveness_checker.close()
            await app.state.redis.close()
            await app.state.db.dispose()
            log.info("shutdown_complete")

    docs = settings.effective_docs_enabled
    app = FastAPI(
        title="Campus Crush API",
        version=settings.app_version,
        docs_url=DOCS_URL if docs else None,
        redoc_url=REDOC_URL if docs else None,
        openapi_url=OPENAPI_URL if docs else None,
        lifespan=lifespan,
    )
    app.state.settings = settings

    install_error_handlers(app)

    app.include_router(health_router)
    app.include_router(build_v1_router())

    # Middleware runs outermost-last-added: context first, then security headers,
    # then CORS, then the body limit closest to the routes.
    app.add_middleware(BodySizeLimitMiddleware, max_bytes=settings.request_max_body_bytes)
    app.add_middleware(NulGuardMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_allowed_origins,
        allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$"
        if settings.app_env.value == "local"
        else None,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        allow_headers=["Content-Type", REQUEST_ID_HEADER, "Idempotency-Key"],
        expose_headers=[REQUEST_ID_HEADER, "Retry-After"],
        max_age=600,
    )
    app.add_middleware(
        SecurityHeadersMiddleware,
        hsts=settings.app_env.is_deployed,
        docs_paths=(DOCS_URL, REDOC_URL) if docs else (),
    )
    app.add_middleware(RequestContextMiddleware)
    return app
