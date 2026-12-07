"""Version 1 of the public API. Every domain router is mounted under ``/v1``.

Breaking changes go into a new version prefix; additive changes (new optional
fields, new endpoints) stay in v1.
"""

from __future__ import annotations

from fastapi import APIRouter

from app.modules.activities.router import router as activities_router
from app.modules.admin.router import router as admin_router
from app.modules.auth.router import router as auth_router
from app.modules.campus.router import router as campus_router
from app.modules.campus_games.router import router as campus_games_router
from app.modules.chat.requests_router import router as chat_requests_router
from app.modules.chat.router import router as chat_router
from app.modules.colleges.router import router as colleges_router
from app.modules.discovery.router import router as discovery_router
from app.modules.duos.router import router as duos_router
from app.modules.engagement.router import router as engagement_router
from app.modules.idcheck.router import router as idcheck_router
from app.modules.likes.router import router as likes_router
from app.modules.listen.router import router as listen_router
from app.modules.media.router import router as media_router
from app.modules.meta.csp import router as csp_router
from app.modules.meta.router import router as meta_router
from app.modules.moderation.router import router as moderation_router
from app.modules.notifications.router import router as notifications_router
from app.modules.payments.router import router as payments_router
from app.modules.profiles.router import router as profiles_router
from app.modules.realtime.gateway import router as realtime_router
from app.modules.rooms.router import router as rooms_router
from app.modules.users.router import router as users_router
from app.modules.verification.router import router as verification_router

API_V1_PREFIX = "/v1"


def build_v1_router() -> APIRouter:
    router = APIRouter(prefix=API_V1_PREFIX)
    router.include_router(meta_router)
    router.include_router(csp_router)
    router.include_router(auth_router)
    router.include_router(users_router)
    router.include_router(colleges_router)
    router.include_router(verification_router)
    router.include_router(idcheck_router)
    router.include_router(profiles_router)
    router.include_router(media_router)
    router.include_router(discovery_router)
    router.include_router(likes_router)
    router.include_router(duos_router)
    router.include_router(chat_router)
    router.include_router(chat_requests_router)
    router.include_router(activities_router)
    router.include_router(rooms_router)
    router.include_router(campus_router)
    router.include_router(campus_games_router)
    router.include_router(listen_router)
    router.include_router(notifications_router)
    router.include_router(engagement_router)
    router.include_router(payments_router)
    router.include_router(admin_router)
    router.include_router(moderation_router)
    router.include_router(realtime_router)
    return router
