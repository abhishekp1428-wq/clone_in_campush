"""The two emails Campus Crush sends a student: the sign-in code and the
payment confirmation.

They are the only things most students will ever see from us outside the app,
and the sign-in code is what someone would phish for, so what they say and how
they are built both matter. These tests hold the rules an email client imposes
(no stylesheet, no flexbox, images hidden) and the words that keep an account
safe.
"""

from __future__ import annotations

import re
from datetime import UTC, datetime, timedelta

import pytest

from app.modules.auth.emails import sign_in_code_email
from app.modules.payments.emails import Receipt, receipt_email

PAID_AT = datetime(2026, 11, 13, 16, 11, tzinfo=UTC)


def a_receipt(**changes: object) -> Receipt:
    values: dict[str, object] = {
        "to": "gaurav@mitsgwl.ac.in",
        "first_name": "Gaurav",
        "plan_name": "Crush+",
        "days": 30,
        "swaps": 15,
        "swap_window_days": 7,
        "messages": None,
        "feature_uses": None,
        "amount_paise": 9900,
        "currency": "INR",
        "paid_at": PAID_AT,
        "valid_until": PAID_AT + timedelta(days=30),
        "payment_id": "pay_RzpSample0001",
        "order_id": "order_RzpSample0001",
    }
    return Receipt(**{**values, **changes})  # type: ignore[arg-type]


def both() -> list[tuple[str, object]]:
    return [
        ("sign-in code", sign_in_code_email("gaurav@mitsgwl.ac.in", "417302", 10)),
        ("receipt", receipt_email(a_receipt())),
    ]


# --- the sign-in code ---------------------------------------------------------------------------


def test_the_code_is_in_the_subject_so_a_phone_shows_it_without_opening() -> None:
    email = sign_in_code_email("gaurav@mitsgwl.ac.in", "417302", 10)
    assert email.subject == "417302 is your Campus Crush code"
    # tests/auth/conftest.py and the browser suite read the code from here.
    assert re.fullmatch(r"\d{6} is your Campus Crush code", email.subject)


def test_the_code_email_says_what_it_is_for_and_how_long_it_lasts() -> None:
    email = sign_in_code_email("gaurav@mitsgwl.ac.in", "417302", 10)
    for part in (email.text, email.html):
        assert "417302" in part
        assert "expires in 10 minutes" in part
        assert "used once" in part


def test_one_minute_is_not_called_1_minutes() -> None:
    email = sign_in_code_email("gaurav@mitsgwl.ac.in", "417302", 1)
    assert "expires in a minute" in email.text
    assert "1 minutes" not in email.text


def test_every_code_email_warns_that_we_never_ask_for_it() -> None:
    """Someone phoning a student and asking them to read out the code is how
    accounts behind a one-time code are actually taken."""
    email = sign_in_code_email("gaurav@mitsgwl.ac.in", "417302", 10)
    for part in (email.text, email.html):
        assert "never ask you for it" in part
        assert "nobody can get" in part
    assert "didn't try to sign in" in email.text
    # An apostrophe is escaped on its way into HTML, and still reads as one.
    assert "didn&#x27;t try to sign in" in email.html


# --- the receipt --------------------------------------------------------------------------------


def test_the_receipt_states_exactly_what_was_paid_for() -> None:
    email = receipt_email(a_receipt())
    assert email.subject == "Your Crush+ is active · ₹99 paid"
    for part in (email.text, email.html):
        assert "₹99" in part
        assert "Crush+ (30 days)" in part
        # Crush+ is paid for by the month and handed out by the week; the
        # receipt has to say both, or it reads as a worse deal than it is.
        assert "60 swaps across the 30 days — 15 a week" in part
        assert "pay_RzpSample0001" in part
        assert "IST" in part  # the time is the student's, not UTC


def test_the_receipt_promises_no_renewal_and_claims_to_be_no_invoice() -> None:
    """Campus Crush issues no GST invoices, so the word must not appear."""
    email = receipt_email(a_receipt())
    assert "Nothing renews by itself" in email.text
    assert "invoice" not in email.text.lower()
    assert "invoice" not in email.html.lower()


def test_an_unlimited_allowance_is_worded_not_printed_as_null() -> None:
    email = receipt_email(
        a_receipt(swaps=None, swap_window_days=None, messages=None, feature_uses=None)
    )
    assert "Unlimited swaps" in email.text
    assert "None" not in email.text


def test_paise_are_shown_when_a_price_has_them() -> None:
    assert "₹49.50" in receipt_email(a_receipt(amount_paise=4950)).text


def test_a_student_with_no_name_is_greeted_without_a_blank() -> None:
    email = receipt_email(a_receipt(first_name=None))
    assert email.text.startswith("Hi,")
    assert "Hi ," not in email.text


# --- what every email must survive ----------------------------------------------------------------


@pytest.mark.parametrize(("name", "email"), both())
def test_each_email_is_built_the_way_mail_clients_need(name: str, email: object) -> None:
    html = email.html  # type: ignore[attr-defined]
    assert html.startswith("<!doctype html>")
    # Gmail drops <style> blocks, so every rule has to be on its element.
    assert "<style" not in html
    assert 'class="' not in html
    # Outlook renders with Word's engine, which knows neither.
    assert "display:flex" not in html
    assert "display:grid" not in html
    # Clients hide images until asked, so a logo would show as a broken box.
    assert "<img" not in html
    # The inbox list shows this instead of guessing at the first words.
    assert 'style="display:none' in html


@pytest.mark.parametrize(("name", "email"), both())
def test_each_email_carries_the_same_name_and_sign_off(name: str, email: object) -> None:
    html = email.html  # type: ignore[attr-defined]
    text = email.text  # type: ignore[attr-defined]
    assert "CAMPUS CRUSH" in html.upper()
    assert "#ff1a7d" in html  # the app's own pink, so it reads as one product
    for part in (html, text):
        assert "SixSevnSocials" in part
        assert "automatic message" in part


@pytest.mark.parametrize(("name", "email"), both())
def test_each_email_has_a_plain_text_version_without_markup(name: str, email: object) -> None:
    text = email.text  # type: ignore[attr-defined]
    assert text.strip()
    assert "<" not in text
    assert "style=" not in text


def test_anything_a_student_chose_is_escaped_into_the_html() -> None:
    """A name is the student's own words, and it reaches an email unchanged."""
    email = receipt_email(a_receipt(first_name="<script>alert(1)</script>"))
    assert "<script>" not in email.html
    assert "&lt;script&gt;" in email.html
