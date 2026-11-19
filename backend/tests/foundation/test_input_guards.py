"""Input the database can't hold, characters that hide, and values with no meaning.

- INPUT-001: a NUL anywhere (path, query, body) reached PostgreSQL and answered 500.
- SEC-023: right-to-left overrides and zero-width characters were stored, which
  lets one name pass for another.
- SET-001: ``appearance`` took any text, and anything over 20 characters was a 500.
"""

from __future__ import annotations

import httpx
import pytest
from pydantic import ValidationError

from app.core.text import mixes_lookalike_scripts, strip_invisible
from app.modules.chat.service import clean_text as clean_message
from app.modules.meta.csp import _violations
from app.modules.profiles.rules import Problems, check_name
from app.modules.profiles.rules import clean_text as clean_answer
from app.modules.users.settings import SettingsPatch, _appearance
from tests.conftest import TEST_ORIGIN

RLO = "\u202e"
ZWSP = "\u200b"
ZWJ = "\u200d"
ZWNJ = "\u200c"


# --- NUL ---------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    "path",
    ["/v1/profiles/ab%00cd", "/v1/discovery/feed?cursor=a%00b", "/v1/meta/client-config?x=%00"],
)
async def test_a_nul_in_the_address_is_a_bad_request(client: httpx.AsyncClient, path: str) -> None:
    response = await client.get(path)
    assert response.status_code == 400
    assert response.json()["code"] == "malformed_request"


async def test_a_nul_in_a_body_is_a_refusal_never_a_server_error(
    client: httpx.AsyncClient,
) -> None:
    """A field with no cleaning of its own reaches the database, which can't
    store a NUL; that refusal is a 422, not the 500 it was."""
    response = await client.post(
        "/v1/auth/email/start",
        json={"email": "student\u0000@example.edu"},
        headers={"Origin": TEST_ORIGIN},
    )
    assert response.status_code == 422, response.text


# --- invisible characters ----------------------------------------------------------------------


def test_direction_overrides_and_zero_width_characters_are_removed() -> None:
    assert strip_invisible(f"Ra{RLO}vi") == "Ravi"
    assert strip_invisible(f"ad{ZWSP}min") == "admin"
    assert strip_invisible("\ufeffhello\u2060") == "hello"
    assert strip_invisible("\u3164") == ""  # a "blank" Hangul filler name


def test_what_scripts_and_emoji_need_is_kept() -> None:
    hindi = f"\u0915\u094d{ZWJ}\u0937"  # a conjunct written with a joiner
    persian_style = f"\u0645\u06cc{ZWNJ}\u062e\u0648\u0627\u0647\u0645"
    technologist = f"\U0001f469{ZWJ}\U0001f4bb"
    for text in (hindi, persian_style, technologist):
        assert strip_invisible(text) == text


def test_free_text_is_cleaned_everywhere_it_is_written() -> None:
    assert clean_answer(f"  I love {RLO}chai  ") == "I love chai"
    assert clean_message(f"hi{ZWSP} there") == "hi there"


def test_a_message_of_nothing_but_invisible_characters_is_empty() -> None:
    from app.core.errors import AppError

    with pytest.raises(AppError) as refused:
        clean_message(ZWSP * 5)
    assert refused.value.code == "message_empty"


def test_a_name_mixing_latin_with_lookalike_letters_is_refused() -> None:
    """Cyrillic \u0430 in place of Latin a is how a name is made to pass for another."""
    assert mixes_lookalike_scripts("\u0410bhay")  # Cyrillic capital A, then Latin
    assert not mixes_lookalike_scripts("Abhay Singh")
    assert not mixes_lookalike_scripts("\u0905\u092d\u092f \u0938\u093f\u0902\u0939")
    all_cyrillic = "\u0410\u043b\u0435\u043a\u0441\u0435\u0439"  # a real name
    assert not mixes_lookalike_scripts(all_cyrillic)

    problems = Problems()
    check_name("\u0410bhay", problems)
    assert problems.fields["name"] == "Write your name in one alphabet."
    fine = Problems()
    assert check_name(f"Ab{RLO}hay", fine) == "Abhay"
    assert fine.fields == {}


# --- appearance --------------------------------------------------------------------------------


@pytest.mark.parametrize("value", ["system", "light", "dark"])
def test_the_appearances_the_app_offers_are_taken(value: str) -> None:
    assert SettingsPatch.model_validate({"appearance": value}).appearance == value


@pytest.mark.parametrize("value", ["purple", "x" * 30, ""])
def test_any_other_appearance_is_refused(value: str) -> None:
    with pytest.raises(ValidationError):
        SettingsPatch.model_validate({"appearance": value})


def test_an_appearance_stored_before_the_rule_reads_as_the_default() -> None:
    assert _appearance("dark") == "dark"
    assert _appearance("neon-green") == "system"


# --- CSP reports -------------------------------------------------------------------------------


def test_csp_reports_keep_only_what_fixes_the_policy() -> None:
    legacy = {
        "csp-report": {
            "document-uri": "https://campuscrush.cc/discover?token=secret",
            "effective-directive": "script-src-elem",
            "blocked-uri": "https://evil.example/x.js?a=1",
            "script-sample": "alert(document.cookie)",
        }
    }
    reporting_api = [
        {
            "type": "csp-violation",
            "body": {
                "documentURL": "https://campuscrush.cc/plan",
                "effectiveDirective": "img-src",
                "blockedURL": "inline",
                "disposition": "report",
            },
        },
        {"type": "deprecation", "body": {}},
    ]
    assert _violations(legacy) == [
        {
            "directive": "script-src-elem",
            "blocked": "https://evil.example",
            "page": "/discover",
            "disposition": "report",
        }
    ]
    assert _violations(reporting_api) == [
        {"directive": "img-src", "blocked": "inline", "page": "/plan", "disposition": "report"}
    ]
    assert _violations("not a report") == []


async def test_the_report_endpoint_always_answers_no_content(client: httpx.AsyncClient) -> None:
    for body in (b'{"csp-report": {"blocked-uri": "inline"}}', b"not json", b"[]"):
        response = await client.post(
            "/v1/csp-reports", content=body, headers={"Content-Type": "application/csp-report"}
        )
        assert response.status_code == 204
