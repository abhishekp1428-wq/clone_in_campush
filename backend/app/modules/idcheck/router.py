"""Sending a college ID or library card, and asking where it stands.

The operator side lives in the admin console (``/v1/admin/id-checks``): only
there is the photograph ever returned, and only until the decision is made.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends

from app.core.deps import SessionDep, SettingsDep
from app.core.errors import PROBLEM_RESPONSES
from app.core.origin import require_trusted_origin
from app.modules.auth.deps import IpHashDep
from app.modules.colleges.deps import CurrentMemberDep
from app.modules.idcheck import service
from app.modules.idcheck.schemas import IdCardSubmit, IdCheckOut
from app.modules.media.deps import StorageDep

router = APIRouter(
    prefix="/verification/id-card",
    tags=["verification"],
    dependencies=[Depends(require_trusted_origin)],
    responses=PROBLEM_RESPONSES,
)


@router.get("", response_model=IdCheckOut, summary="Where the student's ID check stands")
async def get_id_check(member: CurrentMemberDep, db: SessionDep) -> IdCheckOut:
    return service.view(await service.latest(db, member.user.id))


@router.post(
    "",
    response_model=IdCheckOut,
    summary="Send a college ID or library card for an operator to check",
)
async def post_id_check(
    body: IdCardSubmit,
    member: CurrentMemberDep,
    db: SessionDep,
    storage: StorageDep,
    settings: SettingsDep,
    ip_hash: IpHashDep,
) -> IdCheckOut:
    return await service.submit(
        db, storage, settings, member.user.id, body.kind, body.media_asset_id, ip_hash
    )
