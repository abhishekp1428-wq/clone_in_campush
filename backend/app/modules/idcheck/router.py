"""Sending a college ID or library card, and asking where it stands.

The answer comes back in the same request. The photo is read in memory and
dropped; it is never stored and never returned.
"""

from __future__ import annotations

import base64
import binascii
from typing import Annotated

from fastapi import APIRouter, Depends, Request

from app.core.deps import SessionDep, SettingsDep
from app.core.errors import PROBLEM_RESPONSES, AppError, unprocessable
from app.core.origin import require_trusted_origin
from app.core.rate_limit import Limit
from app.db.enums import IdCardKind
from app.db.models import User
from app.modules.auth.deps import IpHashDep, RateLimiterDep, per_account
from app.modules.idcheck import service
from app.modules.idcheck.reader import CardReader
from app.modules.idcheck.schemas import IdCardSubmit, IdCheckOut
from app.modules.verification.deps import LiveCheckedMemberDep

router = APIRouter(
    prefix="/verification/id-card",
    tags=["verification"],
    dependencies=[Depends(require_trusted_origin)],
    responses=PROBLEM_RESPONSES,
)


def get_card_reader(request: Request) -> CardReader:
    reader: CardReader = request.app.state.card_reader
    return reader


CardReaderDep = Annotated[CardReader, Depends(get_card_reader)]


@router.get(
    "",
    response_model=IdCheckOut,
    summary="Where the student's ID check stands",
    dependencies=[per_account(Limit("id_check_read", 60, 60), fail_open=True)],
)
async def get_id_check(student: LiveCheckedMemberDep, db: SessionDep) -> IdCheckOut:
    user = await db.get(User, student.user.id)
    verified = user is not None and user.id_verified_at is not None
    return service.view(await service.latest(db, student.user.id), verified=verified)


@router.post(
    "",
    response_model=IdCheckOut,
    summary="Send a photo of a college ID or library card; it is checked at once",
    # Each try is read by Amazon (and paid for); a real student needs a few.
    dependencies=[
        per_account(Limit("id_check_submit", 10, 3600)),
        per_account(Limit("id_check_submit_day", 30, 86_400)),
    ],
)
async def post_id_check(
    body: IdCardSubmit,
    student: LiveCheckedMemberDep,
    db: SessionDep,
    settings: SettingsDep,
    reader: CardReaderDep,
    limiter: RateLimiterDep,
    ip_hash: IpHashDep,
    request: Request,
) -> IdCheckOut:
    if body.kind is IdCardKind.LIBRARY_CARD and body.date_of_birth is None:
        raise unprocessable(
            "date_of_birth_required",
            "Library cards don't show a date of birth, so enter yours.",
            fields={"dateOfBirth": "required"},
        )
    try:
        photo = base64.b64decode(body.photo, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise AppError(422, "photo_unusable", "That photo couldn't be opened.") from exc
    return await service.submit(
        db,
        reader=reader,
        cipher=request.app.state.field_cipher,
        limiter=limiter,
        secret=settings.auth_secret.get_secret_value(),
        user_id=student.user.id,
        kind=body.kind,
        photo=photo,
        typed_date_of_birth=body.date_of_birth if body.kind is IdCardKind.LIBRARY_CARD else None,
        ip_hash=ip_hash,
    )
