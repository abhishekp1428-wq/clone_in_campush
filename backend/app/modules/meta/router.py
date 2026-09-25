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

router = APIRouter(prefix="/meta", tags=["meta"])


class OtpClientConfig(ApiModel):
    code_length: int
    resend_cooldown_seconds: int


class ClientConfig(ApiModel):
    google_client_id: str | None
    otp: OtpClientConfig


@router.get("/client-config", response_model=ClientConfig, summary="Public client configuration")
async def client_config(settings: SettingsDep) -> ClientConfig:
    return ClientConfig(
        google_client_id=settings.google_client_id,
        otp=OtpClientConfig(
            code_length=OTP_LENGTH,
            resend_cooldown_seconds=settings.auth_otp_resend_cooldown_seconds,
        ),
    )
