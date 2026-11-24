"""The log policy, line by line: what is masked, how exceptions are written, and
what libraries' own lines are allowed to say.

Every secret here is a recognisable string, so "not in the output" means it
never reached a log line in any form (JSON value, traceback, message text).
"""

from __future__ import annotations

import logging
import sys
import threading
import uuid
import warnings
from dataclasses import dataclass

import pytest

from app.core import logging as policy
from app.core.logging import REDACTED, get_logger, redact_sensitive
from tests.security.conftest import capture

log = get_logger("tests.security")

ANSWER = "Zebra-crossing-secret-answer-7f3a"
MESSAGE = "meet me behind the library 9c1d"
EMAIL = "riya.k-secret@mitsgwl.ac.in"


class _BoomError(Exception):
    pass


def _raise_with(message: str) -> None:
    secret_local = "local-variable-secret-55aa"  # noqa: F841 (must never be logged)
    raise _BoomError(message)


# --- the redaction processor ---------------------------------------------------------------


def test_sensitive_keys_are_masked_at_any_depth_whatever_their_case() -> None:
    event = redact_sensitive(
        None,
        "info",
        {
            "event": "something_happened",
            "Password": "pw-secret",
            "sessionToken": "tok-secret",
            "X-Auth-Token": "tok-secret-2",
            "code": "123456",
            "userEmail": EMAIL,
            "messageBody": MESSAGE,
            "ANSWER_TEXT": ANSWER,
            "to": EMAIL,
            "subject": "123456 is your Campus Crush code",
            "nested": {
                "Authorization": "Bearer abc.def.ghi",
                "Cookie": "cc_session=secret-cookie",
                "list": [{"phone": "+91 98765 43210", "fine": 1}, {"deeper": {"text": MESSAGE}}],
                "safe": 1,
            },
            "error_code": "code_invalid",
            "message_id": "3f1e",
            "email_transport": "ses",
            "path": "/v1/auth",
            "attempt": 2,
        },
    )
    for key in ("Password", "sessionToken", "X-Auth-Token", "code", "userEmail", "messageBody"):
        assert event[key] == REDACTED, key
    assert event["ANSWER_TEXT"] == REDACTED
    assert event["to"] == REDACTED
    assert event["subject"] == REDACTED
    nested = event["nested"]
    assert nested["Authorization"] == REDACTED
    assert nested["Cookie"] == REDACTED
    assert nested["list"][0] == {"phone": REDACTED, "fine": 1}
    assert nested["list"][1] == {"deeper": {"text": REDACTED}}
    assert nested["safe"] == 1
    # What says how the system behaved stays readable.
    assert event["error_code"] == "code_invalid"
    assert event["message_id"] == "3f1e"
    assert event["email_transport"] == "ses"
    assert event["path"] == "/v1/auth"
    assert event["attempt"] == 2


def test_long_values_are_cut_short() -> None:
    event = redact_sensitive(None, "info", {"event": "x", "detail": "a" * 50_000, "n": [1] * 3})
    assert len(event["detail"]) < 2_000
    assert "truncated" in event["detail"]
    assert event["n"] == [1, 1, 1]


def test_secrets_inside_free_text_are_masked() -> None:
    event = redact_sensitive(
        None,
        "info",
        {
            "event": "x",
            "detail": f"sent to {EMAIL} with Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig",
            "url": "https://bucket.s3.amazonaws.com/a.jpg?X-Amz-Signature=deadbeef",
            "where": "https://bucket.s3.amazonaws.com/a.jpg?X-Amz-Credential=AKIAABCDEFGHIJKLMNOP",
        },
    )
    rendered = repr(event)
    assert EMAIL not in rendered
    assert "eyJhbGciOiJIUzI1NiJ9" not in rendered
    assert "deadbeef" not in rendered
    assert "AKIAABCDEFGHIJKLMNOP" not in rendered


@dataclass
class _Profile:
    full_name: str
    bio: str


def test_objects_are_logged_by_type_never_by_their_repr() -> None:
    event = redact_sensitive(
        None,
        "info",
        {
            "event": "x",
            "who": _Profile(full_name="Riya Kapoor", bio=ANSWER),
            "error": _BoomError(ANSWER),
            "id": uuid.UUID(int=7),
        },
    )
    assert "Riya" not in repr(event)
    assert ANSWER not in repr(event)
    assert event["error"] == "_BoomError"
    assert event["id"] == str(uuid.UUID(int=7))


# --- exceptions ----------------------------------------------------------------------------


@pytest.mark.parametrize("environment", ["test", "development", "staging", "production"])
def test_an_exception_is_its_type_and_frames_outside_local(
    capsys: pytest.CaptureFixture[str], environment: str
) -> None:
    logs = capture(capsys, environment=environment)
    try:
        _raise_with(f"could not save {ANSWER} for {EMAIL}")
    except _BoomError:
        log.exception("job_failed", job="seal")
    line = logs.event("job_failed")
    assert ANSWER not in logs.text
    assert EMAIL not in logs.text
    assert "local-variable-secret-55aa" not in logs.text
    assert line["error_type"] == "_BoomError"
    assert "_BoomError" in line["exception"]
    # Where it happened: file, line and function, innermost last.
    assert "test_log_policy.py:" in line["exception"]
    assert "in _raise_with" in line["exception"]


def test_the_console_format_is_held_to_the_same_rule(capsys: pytest.CaptureFixture[str]) -> None:
    """LOG_FORMAT=console on a server must not bring the message back."""
    logs = capture(capsys, environment="production", fmt="console")
    try:
        _raise_with(f"could not save {ANSWER}")
    except _BoomError:
        log.exception("job_failed")
    logs.read()
    assert "job_failed" in logs.text
    assert "_BoomError" in logs.text
    assert ANSWER not in logs.text


def test_local_development_sees_the_whole_message_but_no_locals(
    capsys: pytest.CaptureFixture[str],
) -> None:
    logs = capture(capsys, environment="local")
    try:
        _raise_with(f"could not save {ANSWER}")
    except _BoomError:
        log.exception("job_failed", token="tok-secret")
    line = logs.event("job_failed")
    assert ANSWER in line["exception"]
    assert "local-variable-secret-55aa" not in logs.text
    assert line["token"] == REDACTED  # credentials are masked everywhere, local included


def test_local_development_sees_content_keys(capsys: pytest.CaptureFixture[str]) -> None:
    logs = capture(capsys, environment="local")
    log.info("email_written", to=EMAIL, subject="123456 is your Campus Crush code", otp="1")
    line = logs.event("email_written")
    assert line["to"] == EMAIL
    assert line["subject"] == "123456 is your Campus Crush code"
    assert line["otp"] == REDACTED


def test_a_chained_exception_keeps_every_type_and_no_message(
    capsys: pytest.CaptureFixture[str],
) -> None:
    logs = capture(capsys)
    try:
        try:
            raise KeyError(f"duplicate key ({EMAIL})")
        except KeyError as cause:
            raise RuntimeError(f"insert failed: {ANSWER}") from cause
    except RuntimeError:
        log.exception("database_error")
    line = logs.event("database_error")
    assert "KeyError" in line["exception"]
    assert "RuntimeError" in line["exception"]
    assert "direct cause" in line["exception"]
    assert EMAIL not in logs.text
    assert ANSWER not in logs.text


def test_an_exception_passed_as_a_value_is_its_type(capsys: pytest.CaptureFixture[str]) -> None:
    logs = capture(capsys)
    log.warning("waiting_db", error=ConnectionRefusedError(f"refused for {EMAIL}"))
    assert logs.event("waiting_db")["error"] == "ConnectionRefusedError"
    assert EMAIL not in logs.text


def test_a_librarys_traceback_is_rendered_the_same_way(capsys: pytest.CaptureFixture[str]) -> None:
    """asyncio writes the failed task, exception message and all, into its own
    message; its traceback arrives through the standard library."""
    logs = capture(capsys)
    try:
        _raise_with(f"secret {ANSWER}")
    except _BoomError as exc:
        logging.getLogger("asyncio").error(
            "Task exception was never retrieved\nfuture: <Task exception=_BoomError(%r)>",
            str(exc),
            exc_info=exc,
        )
    line = logs.event("Task exception was never retrieved")
    assert line["error_type"] == "_BoomError"
    assert "in _raise_with" in line["exception"]
    assert ANSWER not in logs.text


# --- what libraries say on their own ------------------------------------------------------


def test_uvicorns_websocket_line_has_no_address_or_query(
    capsys: pytest.CaptureFixture[str],
) -> None:
    logs = capture(capsys, level="INFO")
    uvicorn = logging.getLogger("uvicorn.error")
    uvicorn.info(
        '%s - "WebSocket %s" [accepted]', "203.0.113.9:51234", "/v1/realtime?token=ws-secret"
    )
    uvicorn.info('%s - "WebSocket %s" 403', "203.0.113.9:51234", "/v1/realtime?x=ws-secret")
    events = [line["event"] for line in logs.read().lines]
    assert events == ['"WebSocket /v1/realtime" [accepted]', '"WebSocket /v1/realtime" 403']
    assert "ws-secret" not in logs.text
    assert "203.0.113.9" not in logs.text


@pytest.mark.parametrize(
    "library",
    [
        "botocore.endpoint",
        "botocore.parsers",
        "urllib3.connectionpool",
        "websockets",
        # Pillow writes each EXIF tag's value (GPS position, camera serial).
        "PIL.TiffImagePlugin",
        "python_multipart.multipart",
    ],
)
def test_libraries_never_log_request_bodies(
    capsys: pytest.CaptureFixture[str], library: str
) -> None:
    """At DEBUG, botocore writes every request and response body (an email's
    text, temporary AWS credentials) and websockets every frame."""
    logs = capture(capsys, level="DEBUG")
    logging.getLogger(library).debug("Response body: %s", "SecretAccessKey=lib-secret")
    logging.getLogger(library).warning("still says when something is wrong")
    logs.read()
    assert "lib-secret" not in logs.text
    assert "still says when something is wrong" in logs.text


def test_uvicorns_own_debug_output_is_off_on_a_server(capsys: pytest.CaptureFixture[str]) -> None:
    """``uvicorn --log-level debug`` hands websockets' frame log (every chat
    message) to ``uvicorn.error``, and ``trace`` writes each request's headers,
    cookie included, to ``uvicorn.asgi``."""
    loggers = [logging.getLogger(name) for name in ("uvicorn.error", "uvicorn.asgi")]
    before = [logger.level for logger in loggers]
    try:
        for logger in loggers:
            logger.setLevel(5)  # what --log-level trace does
        logs = capture(capsys, environment="staging", level="INFO")
        logging.getLogger("uvicorn.error").debug("< TEXT '%s' [42 bytes]", MESSAGE)
        logging.getLogger("uvicorn.asgi").log(5, "ASGI [1] Started scope=%s", "cc_session=x")
        logging.getLogger("uvicorn.error").info("Application startup complete.")
        logs.read()
    finally:
        for logger, level in zip(loggers, before, strict=True):
            logger.setLevel(level)
    assert MESSAGE not in logs.text
    assert "cc_session" not in logs.text
    assert "Application startup complete." in logs.text


# --- the review's findings ----------------------------------------------------------------


@pytest.mark.parametrize("key", ["phone_number", "handle", "gender", "pronouns", "instagram"])
def test_more_personal_keys_are_masked(key: str) -> None:
    assert redact_sensitive(None, "info", {"event": "x", key: "personal"})[key] == REDACTED


@pytest.mark.parametrize("key", ["passes", "bypass", "pass_count"])
def test_pass_counts_are_not_mistaken_for_passwords(key: str) -> None:
    assert redact_sensitive(None, "info", {"event": "x", key: 3})[key] == 3


def test_an_exception_string_passed_by_a_caller_is_cleaned(
    capsys: pytest.CaptureFixture[str],
) -> None:
    logs = capture(capsys)
    log.warning("x_failed", exception=f"could not send to {EMAIL} " + "y" * 5000)
    line = logs.event("x_failed")
    assert EMAIL not in logs.text
    assert len(line["exception"]) < 2_000


def test_an_exception_group_lists_its_members_types(capsys: pytest.CaptureFixture[str]) -> None:
    logs = capture(capsys)
    try:
        raise ExceptionGroup("two failed", [KeyError(EMAIL), ValueError(ANSWER)])
    except ExceptionGroup:
        log.exception("group_failed")
    line = logs.event("group_failed")
    assert EMAIL not in logs.text
    assert ANSWER not in logs.text
    assert "KeyError" in line["exception"]
    assert "ValueError" in line["exception"]


def test_a_python_warning_is_its_place_and_category(capsys: pytest.CaptureFixture[str]) -> None:
    """Pydantic's serialisation warning quotes the response's ``input_value``."""
    logs = capture(capsys)
    with warnings.catch_warnings():
        warnings.simplefilter("always")
        warnings.warn(
            f"Expected `str` but got `dict` with value `{EMAIL}`", UserWarning, stacklevel=1
        )
    logs.read()
    assert EMAIL not in logs.text
    warned = [line for line in logs.lines if line.get("logger") == "py.warnings"]
    assert warned, logs.text
    assert "UserWarning" in warned[-1]["event"]


def test_a_crash_that_escapes_main_is_logged_safely(capsys: pytest.CaptureFixture[str]) -> None:
    """The worker, the CLI and a migration end in ``asyncio.run``: whatever
    escapes is printed by ``sys.excepthook``."""
    logs = capture(capsys)
    try:
        _raise_with(f"worker died holding {ANSWER}")
    except _BoomError as exc:
        sys.excepthook(type(exc), exc, exc.__traceback__)
    line = logs.event("uncaught_exception")
    assert ANSWER not in logs.text
    assert line["level"] == "critical"
    assert "in _raise_with" in line["exception"]


def test_a_crash_in_a_thread_is_logged_safely(capsys: pytest.CaptureFixture[str]) -> None:
    """Installed as ``threading.excepthook`` unless something else (pytest,
    during a test) already holds it, so it is called directly here."""
    from app.core.logging import _log_uncaught_in_thread

    logs = capture(capsys)
    try:
        _raise_with(f"thread died holding {ANSWER}")
    except _BoomError as exc:
        args = (type(exc), exc, exc.__traceback__, threading.current_thread())
        _log_uncaught_in_thread(threading.ExceptHookArgs(args))
    line = logs.event("uncaught_exception")
    assert ANSWER not in logs.text
    assert line["error_type"] == "_BoomError"


@pytest.mark.parametrize(
    "key", ["not_paid", "slot_position", "hot_path", "spot_price", "robot_count", "adobe_id"]
)
def test_short_secret_parts_match_whole_words_only(key: str) -> None:
    # "otp" and "dob" are short enough to sit inside ordinary words.
    assert not policy._is_secret_key(key)


@pytest.mark.parametrize(
    "key", ["otp", "user_otp", "otpCode", "OTP", "dob", "userDob", "sessionToken", "x-auth-token"]
)
def test_secret_keys_are_still_caught(key: str) -> None:
    assert policy._is_secret_key(key)
