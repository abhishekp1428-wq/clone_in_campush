"""The API error contract (RFC 9457 problem details).

Every error response has ``Content-Type: application/problem+json`` and this
shape::

    {
      "type": "urn:campus-crush:problem:<code>",
      "title": "Human readable summary",
      "status": 422,
      "code": "validation_failed",        # stable, machine-readable
      "detail": "Optional explanation",
      "requestId": "…",                   # matches the X-Request-ID header
      "fields": {"email": "…"},           # only for validation problems
      "retryAfter": 30                    # only when retrying later makes sense
    }

Internal details (exception messages, stack traces, SQL) never appear in a
response, and a validation problem never repeats what was sent. The request id
in the body is the one on the log line, which records the exception's type and
frames (``core.logging``: never its message).
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import AliasChoices, BaseModel, ConfigDict, Field
from sqlalchemy.exc import DBAPIError
from sqlalchemy.exc import TimeoutError as PoolTimeoutError
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.logging import get_logger
from app.core.request_context import current_request_id

PROBLEM_CONTENT_TYPE = "application/problem+json"
_TYPE_PREFIX = "urn:campus-crush:problem:"

log = get_logger(__name__)


class Problem(BaseModel):
    """Error response body (RFC 9457)."""

    model_config = ConfigDict(populate_by_name=True)

    type: str
    title: str
    status: int
    code: str
    detail: str | None = None
    request_id: str | None = Field(
        default=None,
        validation_alias=AliasChoices("request_id", "requestId"),
        serialization_alias="requestId",
    )
    fields: dict[str, str] | None = None
    retry_after: int | None = Field(
        default=None,
        validation_alias=AliasChoices("retry_after", "retryAfter"),
        serialization_alias="retryAfter",
    )


class AppError(Exception):
    """An expected failure with a stable code. Raise it from any layer."""

    def __init__(
        self,
        status: int,
        code: str,
        title: str,
        detail: str | None = None,
        *,
        fields: Mapping[str, str] | None = None,
        retry_after: int | None = None,
        headers: Mapping[str, str] | None = None,
    ) -> None:
        super().__init__(f"{code}: {title}")
        self.status = status
        self.code = code
        self.title = title
        self.detail = detail
        self.fields = dict(fields) if fields else None
        self.retry_after = retry_after
        self.headers = dict(headers) if headers else {}
        # The body's retryAfter and the Retry-After header always agree.
        if retry_after is not None:
            self.headers.setdefault("Retry-After", str(retry_after))


# --- constructors for the status codes the API uses -----------------------------------


def bad_request(code: str, title: str, detail: str | None = None) -> AppError:
    return AppError(400, code, title, detail)


def unauthorized(code: str = "unauthenticated", title: str = "Sign in to continue.") -> AppError:
    return AppError(401, code, title)


def forbidden(code: str, title: str, detail: str | None = None) -> AppError:
    return AppError(403, code, title, detail)


def not_found(code: str = "not_found", title: str = "Not found.") -> AppError:
    return AppError(404, code, title)


def conflict(code: str, title: str, detail: str | None = None) -> AppError:
    return AppError(409, code, title, detail)


def gone(code: str, title: str, detail: str | None = None) -> AppError:
    return AppError(410, code, title, detail)


def too_early(code: str, title: str, detail: str | None = None) -> AppError:
    """425: what was asked for isn't ready yet (a reveal before both have answered)."""
    return AppError(425, code, title, detail)


def unprocessable(
    code: str, title: str, fields: Mapping[str, str] | None = None, detail: str | None = None
) -> AppError:
    return AppError(422, code, title, detail, fields=fields)


def too_many_requests(
    retry_after: int, code: str = "rate_limited", title: str = "Too many requests."
) -> AppError:
    return AppError(429, code, title, retry_after=retry_after)


def service_unavailable(
    code: str = "service_unavailable", title: str = "Service temporarily unavailable."
) -> AppError:
    return AppError(503, code, title)


# --- serialisation -------------------------------------------------------------------


def problem_response(
    status: int,
    code: str,
    title: str,
    detail: str | None = None,
    *,
    fields: Mapping[str, str] | None = None,
    retry_after: int | None = None,
    headers: Mapping[str, str] | None = None,
) -> JSONResponse:
    body = Problem(
        type=f"{_TYPE_PREFIX}{code}",
        title=title,
        status=status,
        code=code,
        detail=detail,
        request_id=current_request_id(),
        fields=dict(fields) if fields else None,
        retry_after=retry_after,
    )
    return JSONResponse(
        body.model_dump(by_alias=True, exclude_none=True),
        status_code=status,
        media_type=PROBLEM_CONTENT_TYPE,
        headers=dict(headers) if headers else None,
    )


def internal_error_response() -> JSONResponse:
    return problem_response(500, "internal_error", "Something went wrong on our side.")


_STATUS_CODES: dict[int, tuple[str, str]] = {
    400: ("bad_request", "The request is not valid."),
    401: ("unauthenticated", "Sign in to continue."),
    403: ("forbidden", "You can't do that."),
    404: ("not_found", "Not found."),
    405: ("method_not_allowed", "Method not allowed."),
    406: ("not_acceptable", "Not acceptable."),
    409: ("conflict", "Conflict."),
    410: ("gone", "This no longer exists."),
    413: ("payload_too_large", "The request body is too large."),
    415: ("unsupported_media_type", "Unsupported media type."),
    422: ("validation_failed", "Some fields are not valid."),
    429: ("rate_limited", "Too many requests."),
    503: ("service_unavailable", "Service temporarily unavailable."),
}


def _field_path(loc: Sequence[Any]) -> str:
    # ("body", "email") -> "email"; ("query", "limit") -> "limit"
    parts = [str(part) for part in loc if part not in ("body", "query", "path", "header")]
    return ".".join(parts) or "request"


INVALID_VALUE = "Invalid value."
# Pydantic builds these messages from the schema alone (the limit, the pattern,
# the allowed values), so they are safe to show. Others quote what was sent: a
# discriminator's tag, a character of a malformed UUID, an email's bad part.
_SCHEMA_MESSAGES = frozenset(
    {
        "missing", "extra_forbidden", "frozen_field", "none_required",
        "string_type", "string_sub_type", "string_unicode", "string_too_short",
        "string_too_long", "string_pattern_mismatch",
        "too_short", "too_long", "greater_than", "greater_than_equal", "less_than",
        "less_than_equal", "multiple_of", "finite_number",
        "int_type", "int_parsing", "int_parsing_size", "int_from_float",
        "float_type", "float_parsing", "bool_type", "bool_parsing",
        "decimal_type", "decimal_parsing", "decimal_max_digits", "decimal_max_places",
        "decimal_whole_digits",
        "literal_error", "enum", "union_tag_not_found",
        "list_type", "tuple_type", "set_type", "frozen_set_type", "dict_type",
        "model_type", "model_attributes_type", "dataclass_type", "json_type",
        "bytes_type", "bytes_too_short", "bytes_too_long",
        "uuid_type", "uuid_version", "url_type", "url_too_long", "url_scheme",
        "date_type", "date_parsing", "date_from_datetime_parsing",
        "date_from_datetime_inexact", "date_past", "date_future",
        "time_type", "time_parsing", "datetime_type", "datetime_parsing",
        "datetime_from_date_parsing", "datetime_object_invalid", "datetime_past",
        "datetime_future", "timezone_naive", "timezone_aware", "timezone_offset",
        "time_delta_type", "time_delta_parsing",
    }
)  # fmt: skip
# A validator's own sentence: shown, unless it repeats any part of what was sent.
_AUTHORED_MESSAGES = {"value_error": "Value error, ", "assertion_error": "Assertion failed, "}
# Any run this long of what was sent, found in the sentence, counts as an echo:
# a validator may quote part of a value, lowercased, stripped or one list item.
_ECHO_RUN = 6


def _normalised(text: str) -> str:
    return " ".join(text.casefold().split())


def _sent_texts(value: Any, depth: int = 0) -> list[str]:
    if isinstance(value, str):
        return [value]
    if isinstance(value, bool) or value is None or depth > 3:
        return []
    if isinstance(value, int | float):
        return [str(value)]
    if isinstance(value, Mapping):
        return [text for item in value.values() for text in _sent_texts(item, depth + 1)]
    if isinstance(value, list | tuple | set | frozenset):
        return [text for item in value for text in _sent_texts(item, depth + 1)]
    return []


def _repeats(sent: Any, sentence: str) -> bool:
    said = _normalised(sentence)
    for text in _sent_texts(sent):
        wrote = _normalised(text)[:500]
        if len(wrote) < 3:
            continue
        if len(wrote) <= _ECHO_RUN:
            if wrote in said:
                return True
        elif any(wrote[i : i + _ECHO_RUN] in said for i in range(len(wrote) - _ECHO_RUN + 1)):
            return True
    return False


def _field_message(error: Mapping[str, Any]) -> str:
    kind = str(error.get("type", ""))
    message = str(error.get("msg", INVALID_VALUE))
    if kind in _SCHEMA_MESSAGES:
        return message
    prefix = _AUTHORED_MESSAGES.get(kind)
    if prefix is not None and not _repeats(error.get("input"), message.removeprefix(prefix)):
        return message
    return INVALID_VALUE


def _validation_fields(errors: Sequence[Mapping[str, Any]]) -> dict[str, str]:
    fields: dict[str, str] = {}
    for error in errors:
        path = _field_path(error.get("loc", ()))
        # Keep the first message per field; never echo the submitted value back.
        fields.setdefault(path, _field_message(error))
    return fields


async def _handle_app_error(_request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, AppError)
    if exc.status >= 500:
        log.error("app_error", error_code=exc.code, status=exc.status)
    return problem_response(
        exc.status,
        exc.code,
        exc.title,
        exc.detail,
        fields=exc.fields,
        retry_after=exc.retry_after,
        headers=exc.headers,
    )


async def _handle_validation_error(_request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, RequestValidationError)
    errors = list(exc.errors())
    if any(error.get("type") == "json_invalid" for error in errors):
        return problem_response(400, "malformed_request", "The request body is not valid JSON.")
    return problem_response(
        422,
        "validation_failed",
        "Some fields are not valid.",
        fields=_validation_fields(errors),
    )


async def _handle_http_exception(_request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, StarletteHTTPException)
    code, title = _STATUS_CODES.get(exc.status_code, ("http_error", "Request failed."))
    headers = dict(exc.headers) if exc.headers else None
    return problem_response(exc.status_code, code, title, headers=headers)


# How long a student is asked to wait when every database connection is busy.
BUSY_RETRY_AFTER_SECONDS = 2
# PostgreSQL's "character not in repertoire": text with a NUL in it, which a
# text column can't hold. A guard refuses these before they get here; this is
# the net under it, so the answer is a 422 and never a 500.
_UNSTORABLE_TEXT = "22021"
# PostgreSQL stopped waiting (``db.database``): a statement past its time limit,
# or a lock not granted in time. A transaction left idle too long loses its
# connection instead, which SQLAlchemy reports as invalidated.
_GAVE_UP = frozenset({"57014", "55P03"})


def _busy() -> JSONResponse:
    return problem_response(
        503,
        "server_busy",
        "We're busy right now. Try again in a moment.",
        retry_after=BUSY_RETRY_AFTER_SECONDS,
        headers={"Retry-After": str(BUSY_RETRY_AFTER_SECONDS)},
    )


async def _handle_pool_timeout(_request: Request, _exc: Exception) -> JSONResponse:
    """Every pooled connection stayed busy for the whole wait (A4): a quick,
    honest "try again in a moment" rather than a slow failure."""
    log.warning("database_pool_exhausted")
    return _busy()


async def _handle_database_error(_request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, DBAPIError)
    sqlstate = getattr(exc.orig, "sqlstate", None)
    if sqlstate == _UNSTORABLE_TEXT:
        return problem_response(422, "text_invalid", "That text has characters it can't.")
    if sqlstate in _GAVE_UP or exc.connection_invalidated:
        log.warning("database_gave_up", sqlstate=sqlstate)
        return _busy()
    # Anything else is a real fault, answered as a 500 and logged by its
    # SQLSTATE and frames: the message quotes the statement, its parameters and
    # PostgreSQL's DETAIL line ("Key (email)=(...)"), so it is never logged.
    log.error("database_error", sqlstate=sqlstate, exc_info=exc)
    return internal_error_response()


def install_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(AppError, _handle_app_error)
    app.add_exception_handler(RequestValidationError, _handle_validation_error)
    app.add_exception_handler(StarletteHTTPException, _handle_http_exception)
    app.add_exception_handler(PoolTimeoutError, _handle_pool_timeout)
    app.add_exception_handler(DBAPIError, _handle_database_error)


# OpenAPI: the shared error responses every route documents.
PROBLEM_RESPONSES: dict[int | str, dict[str, Any]] = {
    status: {"model": Problem, "description": title, "content": {PROBLEM_CONTENT_TYPE: {}}}
    for status, (_, title) in _STATUS_CODES.items()
    if status in (400, 401, 403, 404, 409, 422, 429, 503)
}


def problem_doc(status: int, description: str) -> dict[int | str, dict[str, Any]]:
    """OpenAPI for one more problem status a router can answer with (e.g. 410)."""
    return {
        status: {
            "model": Problem,
            "description": description,
            "content": {PROBLEM_CONTENT_TYPE: {}},
        }
    }
