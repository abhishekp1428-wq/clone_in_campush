"""Duo chat (MS1 to MS4): the conversation inside a Duo.

Every endpoint needs a verified student who is one of the Duo's two members,
while it's open (404 otherwise; 410 once it ended).
"""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response, status

from app.core.deps import FieldCipherDep, SessionDep
from app.core.errors import PROBLEM_RESPONSES, problem_doc
from app.core.origin import require_trusted_origin
from app.modules.auth.deps import RateLimiterDep
from app.modules.chat import service
from app.modules.chat.schemas import (
    DeliveredUpTo,
    MessageCreate,
    MessageEdit,
    MessageOut,
    MessagesPage,
    ReactionSet,
    ReadUpTo,
)
from app.modules.verification.deps import CurrentStudentDep

router = APIRouter(
    prefix="/duos/{duo_id}/messages",
    tags=["chat"],
    dependencies=[Depends(require_trusted_origin)],
    responses={**PROBLEM_RESPONSES, **problem_doc(410, "The Duo has ended.")},
)


@router.get("", response_model=MessagesPage, summary="Messages in order, a page at a time (MS1)")
async def get_messages(
    duo_id: uuid.UUID,
    student: CurrentStudentDep,
    db: SessionDep,
    cipher: FieldCipherDep,
    before: Annotated[int | None, Query(ge=1)] = None,
    after: Annotated[int | None, Query(ge=0)] = None,
    limit: Annotated[int, Query(ge=1, le=service.PAGE_MAX)] = service.PAGE_DEFAULT,
) -> MessagesPage:
    return await service.page(
        db, cipher, student.user.id, duo_id, before=before, after=after, limit=limit
    )


@router.post(
    "",
    response_model=MessageOut,
    status_code=status.HTTP_201_CREATED,
    summary="Send a message; the same clientMessageId again returns the first (MS2)",
    responses={200: {"description": "A retry: the message sent the first time"}},
)
async def post_message(
    duo_id: uuid.UUID,
    body: MessageCreate,
    response: Response,
    student: CurrentStudentDep,
    db: SessionDep,
    cipher: FieldCipherDep,
    limiter: RateLimiterDep,
) -> MessageOut:
    await limiter.hit(service.SEND_LIMIT, str(student.user.id))
    message, created = await service.send(db, cipher, student.user.id, duo_id, body)
    if not created:
        response.status_code = status.HTTP_200_OK
    return message


@router.put(
    "/{message_id}/reaction",
    response_model=MessageOut,
    summary="Set or clear the student's reaction on a message (MS3)",
)
async def put_reaction(
    duo_id: uuid.UUID,
    message_id: uuid.UUID,
    body: ReactionSet,
    student: CurrentStudentDep,
    db: SessionDep,
    cipher: FieldCipherDep,
    limiter: RateLimiterDep,
) -> MessageOut:
    await limiter.hit(service.REACT_LIMIT, str(student.user.id))
    return await service.react(db, cipher, student.user.id, duo_id, message_id, body.emoji)


@router.post(
    "/read",
    response_model=ReadUpTo,
    summary="The student has read up to this message (MS4); it only moves forward",
)
async def post_read(
    duo_id: uuid.UUID,
    body: ReadUpTo,
    student: CurrentStudentDep,
    db: SessionDep,
    limiter: RateLimiterDep,
) -> ReadUpTo:
    await limiter.hit(service.READ_LIMIT, str(student.user.id))
    return ReadUpTo(up_to_seq=await service.mark_read(db, student.user.id, duo_id, body.up_to_seq))


@router.patch(
    "/{message_id}",
    response_model=MessageOut,
    summary="Change the words of a message the student sent",
)
async def patch_message(
    duo_id: uuid.UUID,
    message_id: uuid.UUID,
    body: MessageEdit,
    student: CurrentStudentDep,
    db: SessionDep,
    cipher: FieldCipherDep,
    limiter: RateLimiterDep,
) -> MessageOut:
    await limiter.hit(service.SEND_LIMIT, str(student.user.id))
    return await service.edit(db, cipher, student.user.id, duo_id, message_id, body.text)


@router.delete(
    "/{message_id}",
    response_model=MessageOut,
    summary="Take a message back for both of them; the other side sees it was deleted",
)
async def delete_message(
    duo_id: uuid.UUID,
    message_id: uuid.UUID,
    student: CurrentStudentDep,
    db: SessionDep,
    cipher: FieldCipherDep,
) -> MessageOut:
    return await service.delete_for_everyone(db, cipher, student.user.id, duo_id, message_id)


@router.delete(
    "/{message_id}/for-me",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Hide a message for this student only; it stays for the other",
)
async def hide_message(
    duo_id: uuid.UUID,
    message_id: uuid.UUID,
    student: CurrentStudentDep,
    db: SessionDep,
) -> None:
    await service.hide_for_me(db, student.user.id, duo_id, message_id)


@router.post(
    "/delivered",
    response_model=DeliveredUpTo,
    summary="This device has the conversation up to here (the second tick)",
)
async def post_delivered(
    duo_id: uuid.UUID,
    body: DeliveredUpTo,
    student: CurrentStudentDep,
    db: SessionDep,
    limiter: RateLimiterDep,
) -> DeliveredUpTo:
    await limiter.hit(service.READ_LIMIT, str(student.user.id))
    return DeliveredUpTo(
        up_to_seq=await service.mark_delivered(db, student.user.id, duo_id, body.up_to_seq)
    )
