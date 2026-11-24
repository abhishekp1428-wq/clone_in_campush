"""Structured logging, and the policy on what a log line may say.

All log output (the API's own, Uvicorn's, SQLAlchemy's and every library's)
goes through structlog: JSON lines in deployed environments, readable console
output locally. Every line carries the request id bound by
``RequestContextMiddleware``.

The policy is enforced here, in the processor chain every line passes through,
rather than at each call (docs/04-operations/SECURITY.md, "Logging and error
reporting"):

* **Credentials and secrets** (passwords, tokens, cookies, sign-in codes,
  signatures, keys, session ids) are masked in every environment.
* **Personal data and content** (email addresses, names, message text,
  answers, subjects, URLs, IP addresses, payloads) are masked everywhere but
  ``APP_ENV=local``, where the data is the developer's own and reading a
  sign-in code in the terminal is the point.
* **An exception** is logged as its type and a traceback of frames (file,
  line, function), never its message or local variables: a message can quote
  anything, from a chat message to the database row that failed. Only
  ``APP_ENV=local`` sees the standard traceback with messages (still no locals).
* Long values are cut short; an object the policy doesn't know is logged by its
  type, never by its ``repr``.

Anything that isn't explicitly ``local`` gets the strict behaviour.
"""

from __future__ import annotations

import datetime as dt
import decimal
import enum
import logging
import re
import sys
import sysconfig
import threading
import traceback
import uuid
from collections.abc import Mapping
from pathlib import Path, PurePath
from types import TracebackType
from typing import Any

import structlog
from structlog.types import EventDict, Processor, WrappedLogger

REDACTED = "[REDACTED]"
TRUNCATED = "…[truncated]"
#: The longest string a line keeps (the rest is cut).
MAX_VALUE_CHARS = 1000
#: Frames kept per exception (the innermost), and exceptions kept per chain.
MAX_FRAMES = 40
MAX_CHAINED = 5
_MAX_DEPTH = 8

#: The one environment that sees exception messages and personal data.
LOCAL_ENVIRONMENT = "local"
_reveal_details = False  # set by configure_logging; strict until told otherwise


def reveals_details() -> bool:
    """Whether this process logs exception messages and personal data
    (``APP_ENV=local`` only)."""
    return _reveal_details


# --- which keys are sensitive -----------------------------------------------------------------

# The lists below are the policy; docs/04-operations/SECURITY.md quotes them, and
# tests/security/test_policy_docs.py fails if the two ever differ.

# Credentials and secrets, masked in every environment: a key containing one of
# these, ignoring case, spaces, "_", "-" and "." (``sessionToken``, ``X-Auth-Token``).
# A part under four letters ("otp", "dob") must be a whole word (``user_otp``).
SECRET_KEY_PARTS = (
    "password", "passwd", "passphrase", "passcode", "secret", "token",
    "authorization", "authorisation", "cookie", "otp", "codehash",
    "apikey", "accesskey", "privatekey", "signature", "credential", "csrf",
    "redflag", "birth", "dob", "sessionid",
)  # fmt: skip
# ...and these whole keys: a "code" on its own is a sign-in code.
SECRET_KEYS = frozenset(
    {"code", "pin", "sign_in_code", "signin_code", "login_code", "verification_code", "auth_code"}
)
# Personal data and content, masked outside local: a key ending in one of these
# words (``email``, ``user_email``, ``messageBody``, ``answer_text``)...
PERSONAL_WORDS = frozenset(
    {
        "email", "emails", "phone", "mobile",
        "message", "messages", "body", "text", "content", "html", "subject",
        "answer", "answers", "choice", "choices", "guess", "guesses",
        "reply", "comment", "comments", "bio", "caption", "prompt", "prompts", "note", "notes",
        "address", "location", "headers", "query", "url", "urls", "uri", "link",
        "key", "keys", "payload", "data", "card", "vpa", "upi",
    }
)  # fmt: skip
# ...or one of these whole keys.
PERSONAL_KEYS = frozenset(
    {
        "to", "cc", "bcc", "recipient", "recipients", "sender",
        "name", "full_name", "first_name", "last_name", "display_name", "legal_name",
        "username", "user_name", "nickname", "handle", "instagram",
        "gender", "pronouns", "phone_number", "mobile_number",
        "ip", "client_ip", "remote_ip", "client_addr", "remote_addr", "client",
        "forwarded_for", "x_forwarded_for", "user_agent",
        "query_string", "lat", "lng", "latitude", "longitude",
    }
)  # fmt: skip
_CAMEL_BOUNDARY = re.compile(r"(?<=[a-z0-9])(?=[A-Z])")
_SEPARATORS = re.compile(r"[\s_.\-]+")


def _words(key: str) -> list[str]:
    return [word for word in _SEPARATORS.split(_CAMEL_BOUNDARY.sub("_", key).lower()) if word]


# Parts this short ("otp", "dob") sit inside ordinary words ("not_paid", "adobe_id"),
# so they count only as a whole word of the key.
_WHOLE_WORD_UNDER = 4


def _is_secret_key(key: str) -> bool:
    words = _words(key)
    squashed = "".join(words)
    return (
        any(
            part in words if len(part) < _WHOLE_WORD_UNDER else part in squashed
            for part in SECRET_KEY_PARTS
        )
        or "_".join(words) in SECRET_KEYS
    )


def _is_personal_key(key: str) -> bool:
    words = _words(key)
    return bool(words) and ("_".join(words) in PERSONAL_KEYS or words[-1] in PERSONAL_WORDS)


# --- secrets inside free text -----------------------------------------------------------------

# Masked in every environment.
_AMZ_PARAM = r"(?i)\b(X-Amz-(?:Signature|Credential|Security-Token))=[^&\s\"']+"
_SECRETS_IN_TEXT = (
    (re.compile(r"(?i)\b(bearer|basic)\s+[\w.~+/=-]{8,}"), rf"\1 {REDACTED}"),
    (re.compile(_AMZ_PARAM), rf"\1={REDACTED}"),
    (re.compile(r"\b(?:AKIA|ASIA)[0-9A-Z]{16}\b"), REDACTED),
)
# Masked outside local.
_EMAIL_IN_TEXT = re.compile(r"[\w.%+-]+@[\w-]+(?:\.[\w-]+)+")


def _clean_text(text: str, reveal: bool) -> str:
    # Scrubbed a little beyond the cut, so nothing straddling it survives in part.
    head = text[: MAX_VALUE_CHARS + 256]
    for pattern, replacement in _SECRETS_IN_TEXT:
        head = pattern.sub(replacement, head)
    if not reveal:
        head = _EMAIL_IN_TEXT.sub(REDACTED, head)
    if len(text) > MAX_VALUE_CHARS:
        return head[:MAX_VALUE_CHARS] + TRUNCATED
    return head


# --- values -----------------------------------------------------------------------------------

_SHOWN_AS_TEXT = (uuid.UUID, dt.date, dt.time, dt.timedelta, decimal.Decimal, PurePath)


def _clean(value: Any, reveal: bool, depth: int = 0) -> Any:
    if value is None or isinstance(value, bool | int | float):
        return value
    if isinstance(value, str):
        return _clean_text(value, reveal)
    if isinstance(value, BaseException):
        return _exception_value(value, reveal)
    if depth >= _MAX_DEPTH:
        return f"<{type(value).__name__}>"
    if isinstance(value, Mapping):
        return {_key(k): _clean_item(k, v, reveal, depth + 1) for k, v in value.items()}
    if isinstance(value, list | tuple | set | frozenset):
        cleaned = [_clean(item, reveal, depth + 1) for item in value]
        return tuple(cleaned) if isinstance(value, tuple) else cleaned
    if isinstance(value, enum.Enum):
        return _clean(value.value, reveal, depth + 1)
    if isinstance(value, _SHOWN_AS_TEXT):
        return str(value)
    # Anything else is logged by its type: a repr can print every field.
    return value if reveal else f"<{type(value).__name__}>"


def _key(key: Any) -> Any:
    return key if key is None or isinstance(key, str | int | float | bool) else str(key)


def _clean_item(key: Any, value: Any, reveal: bool, depth: int) -> Any:
    if isinstance(key, str):
        if _is_secret_key(key):
            return REDACTED
        if not reveal and _is_personal_key(key):
            return REDACTED
    return _clean(value, reveal, depth)


# Added by structlog's ProcessorFormatter while a standard-library line is processed.
_FORMATTER_KEYS = frozenset({"_record", "_from_structlog"})
# Set by render_exceptions on its own ``exception`` text: only that one is left
# as it is. An ``exception=`` a caller passes is cleaned like any other value.
_RENDERED = "_rendered_exception"


def redact_sensitive(_logger: WrappedLogger, _method: str, event_dict: EventDict) -> EventDict:
    """structlog processor: masks sensitive keys anywhere in the event and
    secrets in its text, and cuts what is too long."""
    reveal = _reveal_details
    rendered = event_dict.pop(_RENDERED, False)
    for key in list(event_dict.keys()):
        value = event_dict[key]
        if key in _FORMATTER_KEYS or (key == "exception" and rendered):
            continue  # the formatter's own, and the traceback rendered below
        if key == "event":
            event_dict[key] = _clean(value, reveal)
        else:
            event_dict[key] = _clean_item(key, value, reveal, 0)
    return event_dict


# --- exceptions -------------------------------------------------------------------------------

_BACKEND_ROOT = Path(__file__).resolve().parents[2].as_posix() + "/"
_STDLIB = Path(sysconfig.get_paths()["stdlib"]).as_posix() + "/"


def _short_path(filename: str) -> str:
    path = filename.replace("\\", "/")
    for marker in ("/site-packages/", "/dist-packages/"):
        if marker in path:
            return path.rsplit(marker, 1)[1]
    for prefix in (_BACKEND_ROOT, _STDLIB):
        if path.startswith(prefix):
            return path[len(prefix) :]
    return path


def _type_name(exc: BaseException) -> str:
    cls = type(exc)
    if cls.__module__ == "builtins":
        return cls.__qualname__
    return f"{cls.__module__}.{cls.__qualname__}"


def _chain(exc: BaseException) -> list[BaseException]:
    """``exc`` and what led to it, outermost first, followed as Python does."""
    chain: list[BaseException] = []
    seen: set[int] = set()
    current: BaseException | None = exc
    while current is not None and id(current) not in seen and len(chain) < MAX_CHAINED:
        seen.add(id(current))
        chain.append(current)
        if current.__cause__ is not None:
            current = current.__cause__
        elif not current.__suppress_context__:
            current = current.__context__
        else:
            current = None
    return chain


def _frames(exc: BaseException, indent: str) -> list[str]:
    frames = list(traceback.extract_tb(exc.__traceback__))
    if not frames:
        return []
    lines = [f"{indent}Traceback (most recent call last):"]
    if len(frames) > MAX_FRAMES:
        lines.append(f"{indent}  … {len(frames) - MAX_FRAMES} earlier frames")
        frames = frames[-MAX_FRAMES:]
    lines += [f"{indent}  {_short_path(f.filename)}:{f.lineno} in {f.name}" for f in frames]
    return lines


def _safe_traceback(exc: BaseException, indent: str = "", depth: int = 0) -> list[str]:
    """Python's traceback without what can carry data: every exception's type
    and frames, root cause first, and no message, source line or local."""
    chain = _chain(exc)
    lines: list[str] = []
    for position, item in enumerate(reversed(chain)):
        if position:
            above = chain[len(chain) - position]  # the one just written
            link = (
                "The above exception was the direct cause of the following exception:"
                if item.__cause__ is above
                else "During handling of the above exception, another exception occurred:"
            )
            lines += ["", f"{indent}{link}", ""]
        lines += _frames(item, indent)
        lines.append(f"{indent}{_type_name(item)}")
        if isinstance(item, BaseExceptionGroup) and depth < 2:
            for number, member in enumerate(item.exceptions[:MAX_CHAINED], start=1):
                lines.append(f"{indent}  [{number}]")
                lines += _safe_traceback(member, indent + "    ", depth + 1)
    return lines


def _exception_text(exc: BaseException, reveal: bool) -> str:
    if reveal:
        return "".join(traceback.format_exception(exc)).rstrip()
    return "\n".join(_safe_traceback(exc))


def _exception_value(exc: BaseException, reveal: bool) -> str:
    """An exception passed as a value (``error=exc``)."""
    if reveal:
        return f"{type(exc).__name__}: {exc}"
    return type(exc).__name__


def _exception_of(exc_info: Any) -> BaseException | None:
    if isinstance(exc_info, BaseException):
        return exc_info
    if isinstance(exc_info, tuple):
        found = exc_info[1] if len(exc_info) == 3 else None
        return found if isinstance(found, BaseException) else None
    if exc_info:
        return sys.exc_info()[1]
    return None


def render_exceptions(_logger: WrappedLogger, _method: str, event_dict: EventDict) -> EventDict:
    """structlog processor for every ``exc_info`` (``log.exception``, a library's
    ``exc_info=``): the exception becomes ``error_type`` and an ``exception``
    traceback that, outside local, names types and frames only."""
    exc = _exception_of(event_dict.pop("exc_info", None))
    if exc is None:
        return event_dict
    reveal = _reveal_details
    event_dict.setdefault("error_type", type(exc).__name__)
    event_dict["exception"] = _exception_text(exc, reveal)
    event_dict[_RENDERED] = True
    if not reveal and event_dict.get("_from_structlog") is False:
        # A library's own message can quote the exception (asyncio prints the
        # failed task, exception and all): its first line says what happened.
        event = event_dict.get("event")
        if isinstance(event, str):
            event_dict["event"] = event.split("\n", 1)[0]
    return event_dict


# --- what libraries log on their own ---------------------------------------------------------

#: Libraries that write request and response bodies, URLs or frames at DEBUG
#: (botocore: an email's text and temporary AWS credentials; websockets: every
#: frame). They never log below INFO, whatever LOG_LEVEL says.
_CHATTY_LIBRARIES = (
    "asyncio",
    "boto3",
    "botocore",
    "google.auth",
    "httpcore",
    "httpx",
    "requests",
    "s3transfer",
    "urllib3",
    "websockets",
    # Pillow logs each EXIF tag's value at DEBUG: GPS position, camera serial.
    "PIL",
    "multipart",
    "python_multipart",
)
#: ...and these write every URL, query string included, at INFO.
_URL_LOGGING_LIBRARIES = ("httpx",)
#: Uvicorn's own: at DEBUG it hands websockets' frame log to ``uvicorn.error``,
#: and at TRACE it writes each request's headers (the cookie) to ``uvicorn.asgi``.
_UVICORN_LOGGERS = ("uvicorn", "uvicorn.error", "uvicorn.asgi")
_WEBSOCKET_LINE = '%s - "WebSocket %s"'


def _hide_websocket_client(record: logging.LogRecord) -> bool:
    """Uvicorn logs each WebSocket handshake with the client's address and the
    URL's query string. Neither is kept: the API's own access line records no
    address, and a query string can carry anything."""
    msg = record.msg
    args = record.args
    if (
        record.name.startswith("uvicorn")
        and isinstance(msg, str)
        and msg.startswith(_WEBSOCKET_LINE)
        and isinstance(args, tuple)
        and len(args) >= 2
    ):
        record.msg = msg[len("%s - ") :]
        record.args = (str(args[1]).split("?", 1)[0], *args[2:])
    return True


_WARNING_LINE = re.compile(r"^(?P<where>.*?:\d+): (?P<category>[\w.]+): ")


def _reduce_warning(record: logging.LogRecord) -> bool:
    """A Python warning, captured into logging, is its place and category
    outside local: its text can quote a value (pydantic's serialisation warning
    prints the ``input_value`` of a response)."""
    if record.name == "py.warnings" and not _reveal_details:
        found = _WARNING_LINE.match(record.getMessage())
        record.msg = (
            f"{_short_path(found['where'])}: {found['category']}" if found else "Python warning"
        )
        record.args = ()
    return True


def _log_uncaught(
    exc_type: type[BaseException], exc: BaseException, tb: TracebackType | None
) -> None:
    """``sys.excepthook``: a crash that escapes ``main`` (the API, the worker, the
    CLI, a migration) is logged through the policy instead of Python's default
    traceback, which prints the message."""
    if issubclass(exc_type, KeyboardInterrupt):
        sys.__excepthook__(exc_type, exc, tb)
        return
    get_logger("app.crash").critical("uncaught_exception", exc_info=(exc_type, exc, tb))


def _log_uncaught_in_thread(args: threading.ExceptHookArgs) -> None:
    if args.exc_type is SystemExit or args.exc_value is None:
        return
    get_logger("app.crash").critical(
        "uncaught_exception",
        thread=args.thread.name if args.thread else None,
        exc_info=(args.exc_type, args.exc_value, args.exc_traceback),
    )


def _drop_color_message(_logger: WrappedLogger, _method: str, event_dict: EventDict) -> EventDict:
    # Uvicorn adds a duplicate "color_message"; it's noise in JSON logs.
    event_dict.pop("color_message", None)
    return event_dict


def configure_logging(*, level: str, fmt: str, app_name: str, environment: str) -> None:
    """Configures structlog and the standard library logging once per process."""
    global _reveal_details
    _reveal_details = environment == LOCAL_ENVIRONMENT

    shared: list[Processor] = [
        structlog.contextvars.merge_contextvars,
        structlog.stdlib.add_log_level,
        structlog.stdlib.add_logger_name,
        structlog.processors.TimeStamper(fmt="iso", utc=True),
        _drop_color_message,
        render_exceptions,
        redact_sensitive,
    ]
    renderer: Processor = (
        structlog.processors.JSONRenderer()
        if fmt == "json"
        else structlog.dev.ConsoleRenderer(
            colors=sys.stderr.isatty(),
            # Never a formatter that prints locals (rich's does, by default).
            exception_formatter=structlog.dev.plain_traceback,
        )
    )

    structlog.configure(
        processors=[*shared, structlog.stdlib.ProcessorFormatter.wrap_for_formatter],
        logger_factory=structlog.stdlib.LoggerFactory(),
        wrapper_class=structlog.stdlib.BoundLogger,
        cache_logger_on_first_use=True,
    )

    formatter = structlog.stdlib.ProcessorFormatter(
        foreign_pre_chain=shared,
        processors=[
            structlog.stdlib.ProcessorFormatter.remove_processors_meta,
            renderer,
        ],
    )
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(formatter)
    handler.addFilter(_hide_websocket_client)
    handler.addFilter(_reduce_warning)

    root = logging.getLogger()
    root.handlers.clear()
    root.addHandler(handler)
    root.setLevel(level)

    floor = max(root.getEffectiveLevel(), logging.INFO)
    for name in _CHATTY_LIBRARIES:
        logging.getLogger(name).setLevel(floor)
    for name in _URL_LOGGING_LIBRARIES:
        logging.getLogger(name).setLevel(max(floor, logging.WARNING))
    if not _reveal_details:
        for name in _UVICORN_LOGGERS:
            uvicorn_logger = logging.getLogger(name)
            if uvicorn_logger.getEffectiveLevel() < logging.INFO:
                uvicorn_logger.setLevel(logging.INFO)

    # Uvicorn's own access log is replaced by the request middleware's access line.
    for name in ("uvicorn", "uvicorn.error"):
        logging.getLogger(name).handlers.clear()
        logging.getLogger(name).propagate = True
    logging.getLogger("uvicorn.access").handlers.clear()
    logging.getLogger("uvicorn.access").propagate = False
    logging.getLogger("uvicorn.access").disabled = True

    # Python warnings and uncaught crashes go through the same policy. A hook
    # someone else installed (a test runner's) is left in place.
    logging.captureWarnings(False)  # re-installed, in case something swapped it out
    logging.captureWarnings(True)
    if sys.excepthook is sys.__excepthook__:
        sys.excepthook = _log_uncaught
    if threading.excepthook is threading.__excepthook__:
        threading.excepthook = _log_uncaught_in_thread

    structlog.contextvars.bind_contextvars(service=app_name, environment=environment)


def get_logger(name: str) -> structlog.stdlib.BoundLogger:
    logger: structlog.stdlib.BoundLogger = structlog.stdlib.get_logger(name)
    return logger
