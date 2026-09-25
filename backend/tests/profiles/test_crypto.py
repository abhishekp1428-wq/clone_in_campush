"""Field encryption: bound to owner and purpose, tamper-evident, rotatable."""

from __future__ import annotations

import pytest

from app.core.crypto import DecryptionError, FieldCipher, parse_keyring

OLD = "v1:an-old-but-still-long-enough-field-encryption-key"
NEW = "v2:a-brand-new-long-enough-field-encryption-key-value"


def test_round_trip_and_binding() -> None:
    cipher = FieldCipher(parse_keyring(NEW))
    sealed = cipher.encrypt("Ghosting", purpose="red_flag", owner="alice")
    assert b"Ghosting" not in sealed
    assert cipher.decrypt(sealed, purpose="red_flag", owner="alice") == "Ghosting"
    with pytest.raises(DecryptionError):
        cipher.decrypt(sealed, purpose="red_flag", owner="bob")
    with pytest.raises(DecryptionError):
        cipher.decrypt(sealed, purpose="onboarding_draft", owner="alice")


def test_each_encryption_is_unique() -> None:
    cipher = FieldCipher(parse_keyring(NEW))
    assert cipher.encrypt("same", purpose="p", owner="o") != cipher.encrypt(
        "same", purpose="p", owner="o"
    )


def test_tampering_is_detected() -> None:
    cipher = FieldCipher(parse_keyring(NEW))
    sealed = bytearray(cipher.encrypt("Ghosting", purpose="p", owner="o"))
    sealed[-1] ^= 1
    with pytest.raises(DecryptionError):
        cipher.decrypt(bytes(sealed), purpose="p", owner="o")


def test_rotation_keeps_old_values_readable() -> None:
    old = FieldCipher(parse_keyring(OLD))
    sealed = old.encrypt("before rotation", purpose="p", owner="o")
    rotated = FieldCipher(parse_keyring(f"{NEW},{OLD}"))
    assert rotated.decrypt(sealed, purpose="p", owner="o") == "before rotation"
    assert rotated.needs_rewrite(sealed) is True
    assert rotated.needs_rewrite(rotated.encrypt("x", purpose="p", owner="o")) is False
    retired = FieldCipher(parse_keyring(NEW))
    with pytest.raises(DecryptionError):
        retired.decrypt(sealed, purpose="p", owner="o")


@pytest.mark.parametrize(
    "raw",
    [
        "",
        "no-separator-but-long-enough-secret-value",
        "v1:short",
        "v1:x" * 1,
        f"{NEW},{NEW}",
        "bad id:" + "x" * 40,
    ],
)
def test_bad_keyrings_are_refused(raw: str) -> None:
    with pytest.raises(ValueError, match="FIELD_ENCRYPTION_KEYS"):
        parse_keyring(raw)
