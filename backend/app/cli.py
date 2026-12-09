"""Operator commands, run from ``backend/`` against the configured database.

    python -m app.cli colleges list
    python -m app.cli colleges add --slug iiitm-gwalior --name "IIITM Gwalior" --city Gwalior
    python -m app.cli colleges add-domain --slug iiitm-gwalior --domain iiitm.ac.in [--google]
    python -m app.cli colleges activate|deactivate --slug iiitm-gwalior
    python -m app.cli colleges domain-activate|domain-deactivate --domain iiitm.ac.in
    python -m app.cli colleges domain-google --domain iiitm.ac.in --allow|--deny
    python -m app.cli media setup-local-bucket
    python -m app.cli music list
    python -m app.cli music add --title "…" --artist "…" --key music/x.m4a
        --duration-ms 30000 --licence "CC0"
    python -m app.cli music retire --id <track id>
    python -m app.cli plans grant --email a@college.edu --plan crush_weekly --days 7 [--note …]
    python -m app.cli plans revoke --email a@college.edu
    python -m app.cli plans show --email a@college.edu
    python -m app.cli moderation cases [--status open|closed] [--limit 50]
    python -m app.cli moderation case --id <case id> --operator "name"
    python -m app.cli moderation act --case <case id>
        --action dismiss|warn|remove_content|suspend|ban
        --reason "…" --operator "name" [--content photo:<id> | message:<id>]
    python -m app.cli moderation suspend|ban|restore --email a@college.edu
        --reason "…" --operator "name"
    python -m app.cli accounts delete --email a@college.edu --operator "name"
    python -m app.cli outbox failed [--limit 50]
    python -m app.cli outbox retry --id <event id> | --all

In staging and production these run as a one-off ECS task with the app's
configuration (see docs/03-engineering/build-phases/phase-05/MANUAL_SETUP.md). Every moderation
decision names its operator and a reason, and is kept (docs/03-engineering/build-phases/phase-11).
The media bucket there is created by infrastructure, not by this CLI (MW-022). ``seed`` is
development data and refuses to run anywhere but local and development.
"""

from __future__ import annotations

import argparse
import asyncio
import sys
import uuid
from collections.abc import Awaitable, Callable, Sequence

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.core.config import AppEnv, Settings, load_settings
from app.core.crypto import FieldCipher
from app.core.errors import AppError
from app.core.logging import configure_logging
from app.db.database import Database
from app.db.enums import CaseStatus, ModerationActionKind, UserStatus
from app.db.models import MusicTrack, User
from app.infra import outbox
from app.infra.email import EmailDeliveryError
from app.infra.storage import ObjectStorage, ObjectStorageError
from app.modules.auth import reviewer
from app.modules.auth.users import normalize_email
from app.modules.colleges import admin
from app.modules.likes import admin as plan_admin
from app.modules.moderation import actions as moderation
from app.modules.moderation import admin as moderation_admin
from app.modules.users import deletion


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="python -m app.cli")
    groups = parser.add_subparsers(dest="group", required=True)
    colleges = groups.add_parser("colleges", help="supported colleges and their email domains")
    commands = colleges.add_subparsers(dest="command", required=True)

    commands.add_parser("list", help="every college with its domains")

    add = commands.add_parser("add", help="add a college")
    add.add_argument("--slug", required=True)
    add.add_argument("--name", required=True)
    add.add_argument("--city", required=True)

    add_domain = commands.add_parser("add-domain", help="add an email domain to a college")
    add_domain.add_argument("--slug", required=True)
    add_domain.add_argument("--domain", required=True)
    add_domain.add_argument(
        "--google", action="store_true", help="the domain is Google Workspace: allow Google sign-in"
    )

    for name in ("activate", "deactivate"):
        command = commands.add_parser(name, help=f"{name} a college")
        command.add_argument("--slug", required=True)
    for name in ("domain-activate", "domain-deactivate"):
        command = commands.add_parser(name, help=f"{name.split('-')[1]} an email domain")
        command.add_argument("--domain", required=True)

    google = commands.add_parser("domain-google", help="allow or deny Google sign-in for a domain")
    google.add_argument("--domain", required=True)
    choice = google.add_mutually_exclusive_group(required=True)
    choice.add_argument("--allow", action="store_true")
    choice.add_argument("--deny", action="store_true")

    plans = groups.add_parser("plans", help="paid plans granted by an operator (no payments yet)")
    plan_commands = plans.add_subparsers(dest="command", required=True)
    grant = plan_commands.add_parser("grant", help="give a student a paid plan for some days")
    grant.add_argument("--email", required=True)
    grant.add_argument("--plan", required=True, help="crush_weekly or crush_plus_monthly")
    grant.add_argument("--days", required=True, type=int)
    grant.add_argument("--note")
    for name in ("revoke", "show"):
        command = plan_commands.add_parser(name, help=f"{name} a student's plan")
        command.add_argument("--email", required=True)

    tracks = groups.add_parser("music", help="the catalogue a Campus post can be set to")
    track_commands = tracks.add_subparsers(dest="command", required=True)
    track_commands.add_parser("list", help="every track, active first")
    add_track = track_commands.add_parser("add", help="add a track students can use")
    add_track.add_argument("--title", required=True)
    add_track.add_argument("--artist", required=True)
    add_track.add_argument(
        "--key", required=True, help="its object key in the media bucket (upload it first)"
    )
    add_track.add_argument("--duration-ms", required=True, type=int)
    add_track.add_argument(
        "--licence",
        required=True,
        help='what permits it to be here, in your words: "CC0", "Licensed from X until Y"',
    )
    add_track.add_argument("--sort-order", type=int, default=0)
    retire_track = track_commands.add_parser(
        "retire", help="take a track out of the catalogue (posts made with it keep playing)"
    )
    retire_track.add_argument("--id", required=True)

    cases = groups.add_parser("moderation", help="reports, cases and account restrictions")
    case_commands = cases.add_subparsers(dest="command", required=True)
    listing = case_commands.add_parser("cases", help="cases, most recently updated first")
    listing.add_argument("--status", choices=[s.value for s in CaseStatus], default="open")
    listing.add_argument("--limit", type=int, default=50)
    one = case_commands.add_parser("case", help="one case: its reports and the reported student")
    one.add_argument("--id", required=True, type=uuid.UUID)
    one.add_argument(
        "--operator", required=True, help="who is looking (a reported message is shown)"
    )
    act = case_commands.add_parser("act", help="decide a case (and close it)")
    act.add_argument("--case", required=True, type=uuid.UUID)
    act.add_argument("--action", required=True, choices=[a.value for a in moderation.CASE_ACTIONS])
    act.add_argument("--reason", required=True)
    act.add_argument("--operator", required=True, help="who is deciding (kept with the decision)")
    act.add_argument(
        "--content", help="for remove_content: photo:<photo id> or message:<message id>"
    )
    for name in ("suspend", "ban", "restore"):
        command = case_commands.add_parser(name, help=f"{name} an account")
        command.add_argument("--email", required=True)
        command.add_argument("--reason", required=True)
        command.add_argument("--operator", required=True)

    events = groups.add_parser("outbox", help="events the system gave up delivering")
    event_commands = events.add_subparsers(dest="command", required=True)
    failed = event_commands.add_parser("failed", help="failed events, newest first")
    failed.add_argument("--limit", type=int, default=50)
    retry = event_commands.add_parser("retry", help="deliver failed events again")
    which = retry.add_mutually_exclusive_group(required=True)
    which.add_argument("--id", type=uuid.UUID)
    which.add_argument("--all", action="store_true")

    media = groups.add_parser("media", help="the photo store")
    media_commands = media.add_subparsers(dest="command", required=True)
    media_commands.add_parser(
        "setup-local-bucket",
        help="create the local (docker compose) bucket with CORS and lifecycle rules",
    )

    email_group = groups.add_parser("email", help="email configuration and testing")
    email_commands = email_group.add_subparsers(dest="command", required=True)
    test_email = email_commands.add_parser("test", help="send a test email")
    test_email.add_argument("--to", required=True, help="recipient email address")
    test_email.add_argument("--subject", default="Campus Crush Test Email", help="subject line")

    admin_grp = groups.add_parser("admin", help="admin accounts and access")
    admin_cmds = admin_grp.add_subparsers(dest="command", required=True)
    admin_create = admin_cmds.add_parser("create", help="create an admin account")
    admin_create.add_argument("--email", required=True)
    admin_create.add_argument(
        "--role", choices=["moderator", "support", "admin"], default="moderator"
    )
    admin_cmds.add_parser("list", help="list admin accounts")
    admin_revoke = admin_cmds.add_parser("revoke", help="disable an admin account")
    admin_revoke.add_argument("--email", required=True)

    reviewer_grp = groups.add_parser(
        "reviewer",
        help="a standing sign-in code for one account, for a payment gateway's reviewer",
    )
    reviewer_cmds = reviewer_grp.add_subparsers(dest="command", required=True)
    reviewer_grant = reviewer_cmds.add_parser(
        "grant", help="provision the account and print its code once"
    )
    reviewer_grant.add_argument("--email", required=True, help="the address the code works for")
    reviewer_grant.add_argument(
        "--college", required=True, help="college slug the account belongs to (`colleges list`)"
    )
    reviewer_grant.add_argument(
        "--operator", required=True, help="who is granting it (kept in the audit log)"
    )
    reviewer_grant.add_argument(
        "--days", type=int, default=reviewer.DEFAULT_DAYS, help=f"1-{reviewer.MAX_DAYS}"
    )
    reviewer_grant.add_argument("--note", help="why, e.g. 'Razorpay activation review'")
    reviewer_cmds.add_parser("list", help="every grant and its state")
    reviewer_revoke = reviewer_cmds.add_parser("revoke", help="end access now")
    reviewer_revoke.add_argument("--email", required=True)

    accounts = groups.add_parser("accounts", help="student accounts")
    account_cmds = accounts.add_subparsers(dest="command", required=True)
    account_delete = account_cmds.add_parser(
        "delete",
        help="delete an account for a student who asked by email (campuscrush.cc/delete-account)",
    )
    account_delete.add_argument(
        "--email", required=True, help="the address the request came from, and only that one"
    )
    account_delete.add_argument(
        "--operator", required=True, help="who is acting on it (kept in the audit log)"
    )
    return parser


async def setup_local_bucket(settings: Settings) -> str:
    if settings.app_env not in (AppEnv.LOCAL, AppEnv.TEST) or not settings.media_s3_endpoint_url:
        raise admin.CollegeAdminError(
            "setup-local-bucket is only for a local store (APP_ENV local/test with "
            "MEDIA_S3_ENDPOINT_URL); deployed buckets come from infrastructure"
        )
    try:
        await ObjectStorage(settings).configure_local_bucket(settings.cors_allowed_origins)
    except ObjectStorageError as exc:
        raise admin.CollegeAdminError(
            f"the store at {settings.media_s3_endpoint_url} refused or is down"
        ) from exc
    return f"bucket {settings.media_bucket} ready"


def _describe(listing: admin.CollegeListing) -> str:
    college = listing.college
    state = "active" if college.is_active else "INACTIVE"
    lines = [f"{college.slug}  {college.name} ({college.city})  [{state}]"]
    for domain in listing.domains:
        flags = [] if domain.is_active else ["INACTIVE"]
        if domain.allow_google_sign_in:
            flags.append("google")
        lines.append(f"    @{domain.domain}" + (f"  [{', '.join(flags)}]" if flags else ""))
    return "\n".join(lines)


async def _run(args: argparse.Namespace, db: AsyncSession) -> str:
    handlers: dict[str, Callable[[], Awaitable[str]]] = {
        "list": lambda: _list(db),
        "add": lambda: _done(admin.add_college(db, slug=args.slug, name=args.name, city=args.city)),
        "add-domain": lambda: _done(
            admin.add_domain(
                db, slug=args.slug, domain=args.domain, allow_google_sign_in=args.google
            )
        ),
        "activate": lambda: _done(admin.set_college_active(db, slug=args.slug, active=True)),
        "deactivate": lambda: _done(admin.set_college_active(db, slug=args.slug, active=False)),
        "domain-activate": lambda: _done(
            admin.set_domain_active(db, domain=args.domain, active=True)
        ),
        "domain-deactivate": lambda: _done(
            admin.set_domain_active(db, domain=args.domain, active=False)
        ),
        "domain-google": lambda: _done(
            admin.set_domain_google(db, domain=args.domain, allow=bool(args.allow))
        ),
    }
    return await handlers[args.command]()


async def _music(args: argparse.Namespace, db: AsyncSession, settings: Settings) -> str:
    """The catalogue a Campus post can be set to.

    Operator-filled on purpose. The audio is uploaded to the media bucket
    first (any S3 client will do); this records what it is and what permits it
    to be there. An empty catalogue means the app offers no music at all,
    which is the right thing for it to do until something is licensed.
    """
    if args.command == "add":
        if args.duration_ms <= 0:
            return "duration-ms must be positive"
        key = args.key.strip()
        # A key with nothing behind it would put a track in the catalogue that
        # plays silence, which is worse than offering no music at all.
        if await ObjectStorage(settings).head(key) is None:
            return f"nothing is stored at {key} — upload the audio to the media bucket first"
        track = MusicTrack(
            title=args.title.strip(),
            artist=args.artist.strip(),
            object_key=key,
            duration_ms=args.duration_ms,
            licence=args.licence.strip(),
            sort_order=args.sort_order,
        )
        db.add(track)
        await db.commit()
        return f"added {track.title} — {track.artist} ({track.id})"
    if args.command == "retire":
        try:
            track_id = uuid.UUID(args.id)
        except ValueError:
            return f"not a track id: {args.id}"
        found = await db.get(MusicTrack, track_id)
        if found is None:
            return f"no track with id {args.id}"
        found.is_active = False
        await db.commit()
        # Posts made with it keep playing it until they expire, a day away at most.
        return f"retired {found.title}; posts already using it are unchanged"
    rows = (
        await db.scalars(
            select(MusicTrack).order_by(MusicTrack.is_active.desc(), MusicTrack.sort_order)
        )
    ).all()
    if not rows:
        return "the catalogue is empty, so the app offers no music"
    return "\n".join(
        f"{track.id}  {'active ' if track.is_active else 'retired'}  "
        f"{track.title} — {track.artist}  [{track.licence}]"
        for track in rows
    )


async def _plans(args: argparse.Namespace, db: AsyncSession) -> str:
    if args.command == "grant":
        return await plan_admin.grant(
            db, email=args.email, plan_id=args.plan, days=args.days, note=args.note
        )
    if args.command == "revoke":
        return await plan_admin.revoke(db, email=args.email)
    return await plan_admin.show(db, email=args.email)


async def _moderation(args: argparse.Namespace, db: AsyncSession, settings: Settings) -> str:
    if args.command == "cases":
        return await moderation_admin.list_cases(
            db, status=CaseStatus(args.status), limit=args.limit
        )
    if args.command == "case":
        return await moderation_admin.show_case(
            db,
            case_id=args.id,
            cipher=FieldCipher(settings.field_keyring),
            operator=args.operator,
        )
    operator = moderation.Operator(label=args.operator)
    if args.command == "act":
        decision = await moderation.act_on_case(
            db,
            ObjectStorage(settings),
            case_id=args.case,
            action=ModerationActionKind(args.action),
            reason=args.reason,
            operator=operator,
            content_ref=args.content,
        )
    else:
        decision = await moderation.act_on_account(
            db,
            email=args.email,
            action=ModerationActionKind(args.command),
            reason=args.reason,
            operator=operator,
        )
    return decision.summary


async def _outbox(args: argparse.Namespace, db: AsyncSession) -> str:
    if args.command == "retry":
        count = await outbox.retry_failed(db, None if args.all else args.id)
        return f"{count} event(s) back in line"
    events = await outbox.failed_events(db, args.limit)
    return (
        "\n".join(
            f"{event.id}  {event.topic}  {event.attempts} attempt(s)  {event.last_error}  "
            f"failed {event.failed_at:%Y-%m-%d %H:%M}"
            for event in events
        )
        or "no failed events"
    )


async def _list(db: AsyncSession) -> str:
    listings = await admin.list_colleges(db)
    return "\n".join(_describe(listing) for listing in listings) or "no colleges"


async def _done(action: Awaitable[object]) -> str:
    await action
    return "done"


async def _admin(args: argparse.Namespace, db: AsyncSession) -> str:
    from sqlalchemy import select

    from app.db.enums import AdminRole
    from app.db.models.admin import AdminUser
    from app.modules.admin import totp

    if args.command == "create":
        # Base32, because that is what an authenticator app enrols from. The
        # secret is printed here and never again: it is the account's second
        # factor, so it is not recoverable from the console or the database
        # dump an operator can read.
        totp_secret = totp.generate_secret()
        role = AdminRole(args.role)
        admin_user = AdminUser(
            email=args.email.strip().lower(),
            role=role,
            totp_secret=totp_secret,
        )
        db.add(admin_user)
        await db.commit()
        return "\n".join(
            [
                f"Created admin {admin_user.email} [{role.value}]",
                "",
                "Enrol this account in an authenticator app now; it is shown once:",
                f"  secret: {totp_secret}",
                f"  uri:    {totp.provisioning_uri(totp_secret, admin_user.email)}",
            ]
        )
    if args.command == "list":
        admins = list((await db.scalars(select(AdminUser).order_by(AdminUser.created_at))).all())
        if not admins:
            return "no admin accounts"
        return "\n".join(
            f"{a.email}  [{a.role.value}]  {'active' if a.is_active else 'INACTIVE'}"
            for a in admins
        )
    if args.command == "revoke":
        target_admin = await db.scalar(
            select(AdminUser).where(AdminUser.email == args.email.strip().lower())
        )
        if not target_admin:
            return f"admin not found: {args.email}"
        target_admin.is_active = False
        await db.commit()
        return f"revoked {args.email}"
    return "unknown command"


async def _reviewer(args: argparse.Namespace, db: AsyncSession, settings: Settings) -> str:
    secret = settings.auth_secret.get_secret_value()
    if args.command == "grant":
        granted = await reviewer.grant(
            db,
            email=args.email,
            college_slug=args.college,
            operator=args.operator,
            secret=secret,
            days=args.days,
            note=args.note,
        )
        await db.commit()
        expires = granted.access.expires_at.strftime("%d %B %Y, %H:%M UTC")
        return "\n".join(
            [
                f"Reviewer access for {granted.access.email}",
                f"  college: {granted.college.name}",
                f"  expires: {expires}",
                "",
                "Give the reviewer these two things. The code is shown once and is not",
                "stored anywhere it can be read back:",
                f"  email: {granted.access.email}",
                f"  code:  {granted.code}",
                "",
                "They enter the address on the sign-in screen and type this code when",
                "asked. No email is sent. `reviewer revoke` ends it the moment the",
                "review is over.",
            ]
        )
    if args.command == "list":
        grants = await reviewer.listing(db)
        if not grants:
            return "no reviewer access granted"
        return "\n".join(
            f"{g.email}  [{g.state}]  until {g.expires_at:%Y-%m-%d}  "
            f"by {g.granted_by}  uses {g.uses}  wrong {g.failed_attempts}"
            + (f"  — {g.note}" if g.note else "")
            for g in grants
        )
    if args.command == "revoke":
        ended = await reviewer.revoke(db, args.email)
        await db.commit()
        return f"revoked {args.email}" if ended else f"no active reviewer access for {args.email}"
    return "unknown command"


async def _accounts(args: argparse.Namespace, db: AsyncSession) -> str:
    """A deletion asked for by email, for someone without the app to hand.

    Exactly what Settings -> Delete account does: hidden at once, held 30 days
    (logging in again brings it back), then erased. Act only on a request sent
    from the account's own address: anyone can type someone else's into a form.
    """
    try:
        address = normalize_email(args.email)
    except AppError:
        return f"error: {args.email!r} is not an email address"
    user = await db.scalar(select(User).where(User.email == address))
    if user is None:
        return f"no account for {address}"
    if user.status is not UserStatus.ACTIVE:
        return f"{address} is {user.status.value}: nothing to delete"
    record_audit(
        db,
        "account.deletion_requested_by_email",
        actor_user_id=None,
        target_type="user",
        target_id=user.id,
        details={"by": args.operator},
    )
    await deletion.request_deletion(db, user.id)
    erased = deletion.erases_on(user)
    when = f"{erased:%d %B %Y}" if erased is not None else "in 30 days"
    return (
        f"deletion started for {address}: hidden now, erased on {when} "
        "unless they log in again before then"
    )


async def _email_test(args: argparse.Namespace, settings: Settings) -> str:
    from app.infra.email import OutgoingEmail, build_email_sender

    sender = build_email_sender(settings)
    message = OutgoingEmail(
        to=args.to,
        subject=args.subject,
        text="This is a test email sent from the Campus Crush CLI to check the email setup.",
        html=(
            "<p>This is a test email sent from the <strong>Campus Crush</strong> CLI "
            "to check the email setup.</p>"
        ),
    )
    await sender.send(message)
    where = (
        f"SES in {settings.ses_region}"
        if settings.email_transport == "ses"
        else f"the outbox ({settings.email_outbox_dir})"
    )
    return f"Test email to {args.to} handed to {where}"


async def main(argv: Sequence[str] | None = None) -> int:
    args = _parser().parse_args(argv)
    settings = load_settings()
    # The same log policy as the API and the worker: a command's log lines are
    # masked and its exceptions rendered safely, like theirs.
    configure_logging(
        level=settings.log_level,
        fmt=settings.effective_log_format,
        app_name=f"{settings.app_name}-cli",
        environment=settings.app_env.value,
    )
    database = Database(settings)
    try:
        if args.group == "email":
            print(await _email_test(args, settings))
            return 0
        if args.group == "media":
            print(await setup_local_bucket(settings))
            return 0
        async with database.session() as db:
            if args.group == "admin":
                print(await _admin(args, db))
            elif args.group == "reviewer":
                print(await _reviewer(args, db, settings))
            elif args.group == "plans":
                print(await _plans(args, db))
            elif args.group == "music":
                print(await _music(args, db, settings))
            elif args.group == "moderation":
                print(await _moderation(args, db, settings))
            elif args.group == "outbox":
                print(await _outbox(args, db))
            elif args.group == "accounts":
                print(await _accounts(args, db))
            else:
                print(await _run(args, db))
    except (
        admin.CollegeAdminError,
        plan_admin.PlanAdminError,
        moderation.ModerationError,
        reviewer.ReviewerError,
        ObjectStorageError,
        EmailDeliveryError,
    ) as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1
    finally:
        await database.dispose()
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
