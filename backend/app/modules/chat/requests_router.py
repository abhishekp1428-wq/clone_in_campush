"""/v1/chat-requests: asking to talk to somebody a Campus game was played with.

Three endpoints, and deliberately no fourth. There is no "my sent requests":
a declined ask is silent, and a screen that showed one waiting would make
being turned down legible, which is the thing this design is most careful to
avoid.
"""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, status

from app.core.deps import FieldCipherDep, RedisDep, SessionDep
from app.core.errors import PROBLEM_RESPONSES
from app.core.origin import require_trusted_origin
from app.core.rate_limit import Limit
from app.modules.auth.deps import RateLimiterDep
from app.modules.campus.games import partner_in
from app.modules.campus.service import main_photo_urls
from app.modules.chat import requests as service
from app.modules.chat.schemas import (
    ChatRequestAnswer,
    ChatRequestAnswered,
    ChatRequestCreate,
    ChatRequestOut,
    ChatRequestPersonOut,
    ChatRequestsOut,
)
from app.modules.media.deps import MediaUrlsDep
from app.modules.verification.deps import CurrentStudentDep

#: Asking costs a message, so the allowance is the real limit. This is only
#: here so a loop cannot hammer the game lookup.
ASK_LIMIT = Limit("chat-request", max_hits=10, window_seconds=3600)

router = APIRouter(
    prefix="/chat-requests",
    tags=["chat"],
    dependencies=[Depends(require_trusted_origin)],
    responses=PROBLEM_RESPONSES,
)


@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
    response_model=ChatRequestAnswered,
    summary="Ask the person you just played a Campus game with if you can talk",
)
async def ask(
    body: ChatRequestCreate,
    student: CurrentStudentDep,
    db: SessionDep,
    redis: RedisDep,
    cipher: FieldCipherDep,
    limiter: RateLimiterDep,
) -> ChatRequestAnswered:
    await limiter.hit(ASK_LIMIT, str(student.user.id))
    # Who they played with comes from the live game, never from the browser:
    # that is what keeps this from being a way to message anybody at all.
    other_id = await partner_in(redis, body.game_id, student.user.id)
    await service.ask(db, cipher, student.user.id, other_id, body.game_id, body.text)
    return ChatRequestAnswered()


@router.get(
    "",
    response_model=ChatRequestsOut,
    summary="Asks waiting for this student's answer",
)
async def waiting(
    student: CurrentStudentDep, db: SessionDep, cipher: FieldCipherDep, urls: MediaUrlsDep
) -> ChatRequestsOut:
    found = await service.waiting_for(db, cipher, student.user.id)
    photos = await main_photo_urls(db, urls, [profile.user_id for _, profile, _ in found])
    return ChatRequestsOut(
        items=[
            ChatRequestOut(
                id=request.id,
                from_person=ChatRequestPersonOut(
                    public_id=profile.public_id,
                    name=profile.name,
                    photo_url=photos.get(profile.user_id),
                ),
                text=text,
                created_at=request.created_at,
            )
            for request, profile, text in found
        ]
    )


@router.post(
    "/{request_id}",
    response_model=ChatRequestAnswered,
    summary="Say yes (which opens the Duo) or no (which says nothing to anyone)",
)
async def answer(
    request_id: uuid.UUID,
    body: ChatRequestAnswer,
    student: CurrentStudentDep,
    db: SessionDep,
    cipher: FieldCipherDep,
) -> ChatRequestAnswered:
    match = await service.answer(db, cipher, student.user.id, request_id, accept=body.accept)
    return ChatRequestAnswered(duo_id=match.id if match else None)
