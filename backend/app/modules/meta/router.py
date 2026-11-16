"""/v1/meta/client-config: the values the web app needs at runtime, all public.

Serving them from the API (instead of build-time variables) means one frontend
build works in every environment, and the server stays the single source of
truth (e.g. whether Google sign-in is enabled).
"""

from __future__ import annotations

from fastapi import APIRouter

from app.core.deps import SettingsDep
from app.core.schemas import ApiModel
from app.core.security import OTP_LENGTH
from app.modules.media import video

router = APIRouter(prefix="/meta", tags=["meta"])


class OtpClientConfig(ApiModel):
    code_length: int
    resend_cooldown_seconds: int


class ClientConfig(ApiModel):
    google_client_id: str | None
    otp: OtpClientConfig
    #: Whether this server will take a video at all. The app asks rather than
    #: assumes, so a file picker never offers something the server refuses.
    video_posts: bool = False
    #: The longest one may be, so the app can say so before the upload.
    video_max_seconds: int = video.MAX_SECONDS


@router.get("/client-config", response_model=ClientConfig, summary="Public client configuration")
async def client_config(settings: SettingsDep) -> ClientConfig:
    return ClientConfig(
        google_client_id=settings.google_client_id,
        otp=OtpClientConfig(
            code_length=OTP_LENGTH,
            resend_cooldown_seconds=settings.auth_otp_resend_cooldown_seconds,
        ),
        video_posts=settings.media_video_enabled,
        video_max_seconds=video.MAX_SECONDS,
    )
