"""Sending a college ID or library card, and asking where it stands.

The operator side lives in the admin console (``/v1/admin/id-checks``): only
there is the photograph ever returned, and only until the decision is made.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends

from app.core.deps import SessionDep, SettingsDep
from app.core.errors import PROBLEM_RESPONSES
from app.core.origin import require_trusted_origin
from app.core.rate_limit import Limit
from app.modules.auth.deps import IpHashDep, per_account
from app.modules.idcheck import service
from app.modules.idcheck.schemas import IdCardSubmit, IdCheckOut
from app.modules.media.deps import StorageDep
from app.modules.verification.deps import CurrentStudentDep

router = APIRouter(
    prefix="/verification/id-card",
    tags=["verification"],
    dependencies=[Depends(require_trusted_origin)],
    responses=PROBLEM_RESPONSES,
)


@router.get(
    "",
    response_model=IdCheckOut,
    summary="Where the student's ID check stands",
    # The waiting screen asks now and then; nothing needs it faster.
    dependencies=[per_account(Limit("id_check_read", 60, 60), fail_open=True)],
)
async def get_id_check(student: CurrentStudentDep, db: SessionDep) -> IdCheckOut:
    return service.view(await service.latest(db, student.user.id))


@router.post(
    "",
    response_model=IdCheckOut,
    summary="Send a college ID or library card for an operator to check",
    # One card waits at a time anyway; this bounds sending again after a refusal.
    dependencies=[per_account(Limit("id_check_submit", 10, 3600))],
)
async def post_id_check(
    body: IdCardSubmit,
    student: CurrentStudentDep,
    db: SessionDep,
    storage: StorageDep,
    settings: SettingsDep,
    ip_hash: IpHashDep,
) -> IdCheckOut:
    return await service.submit(
        db, storage, settings, student.user.id, body.kind, body.media_asset_id, ip_hash
    )
