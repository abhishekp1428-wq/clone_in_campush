"""Field encryption for private data (red flags in a student's own words,
onboarding drafts).

AES-256-GCM with a versioned keyring from ``FIELD_ENCRYPTION_KEYS``
(``id:secret`` pairs, comma-separated, the first one active). Each secret is
turned into a 256-bit key with SHA-256, so it must itself be high-entropy
(config enforces 43+ characters when deployed).

Stored format: ``<key id>:`` + 12-byte nonce + ciphertext and tag. The
associated data binds every value to its purpose and owner
(``"red_flag:<user id>"``): a ciphertext copied to another row or another
student doesn't decrypt.

Rotation: put a new pair first and keep the old one until everything written
with it has been rewritten (``docs/03-engineering/build-phases/phase-07/SECURITY.md``).
"""

from __future__ import annotations

import hashlib
import os

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

NONCE_BYTES = 12


class DecryptionError(Exception):
    """Unknown key id, wrong owner or purpose, or tampered data."""


def parse_keyring(raw: str) -> list[tuple[str, bytes]]:
    """``"v2:secret,v1:older"`` → ``[("v2", key), ("v1", key)]`` (validated)."""
    keyring: list[tuple[str, bytes]] = []
    for entry in (part.strip() for part in raw.split(",")):
        if not entry:
            continue
        key_id, sep, secret = entry.partition(":")
        if not sep or not key_id.isalnum() or len(key_id) > 16:
            raise ValueError("each FIELD_ENCRYPTION_KEYS entry must look like id:secret")
        if len(secret) < 32:
            raise ValueError(
                f"FIELD_ENCRYPTION_KEYS entry {key_id!r} must be at least 32 characters"
            )
        if any(existing == key_id for existing, _ in keyring):
            raise ValueError(f"FIELD_ENCRYPTION_KEYS has {key_id!r} twice")
        keyring.append((key_id, hashlib.sha256(secret.encode("utf-8")).digest()))
    if not keyring:
        raise ValueError("FIELD_ENCRYPTION_KEYS needs at least one id:secret entry")
    return keyring


class FieldCipher:
    def __init__(self, keyring: list[tuple[str, bytes]]) -> None:
        self._active_id, active_key = keyring[0]
        self._active = AESGCM(active_key)
        self._by_id = {key_id: AESGCM(key) for key_id, key in keyring}

    @staticmethod
    def _context(purpose: str, owner: str) -> bytes:
        return f"{purpose}:{owner}".encode()

    def encrypt(self, plaintext: str, *, purpose: str, owner: str) -> bytes:
        nonce = os.urandom(NONCE_BYTES)
        sealed = self._active.encrypt(
            nonce, plaintext.encode("utf-8"), self._context(purpose, owner)
        )
        return self._active_id.encode("ascii") + b":" + nonce + sealed

    def decrypt(self, stored: bytes, *, purpose: str, owner: str) -> str:
        key_id, sep, rest = stored.partition(b":")
        cipher = self._by_id.get(key_id.decode("ascii", "replace")) if sep else None
        if cipher is None or len(rest) <= NONCE_BYTES:
            raise DecryptionError("unknown key or malformed value")
        try:
            plain = cipher.decrypt(
                rest[:NONCE_BYTES], rest[NONCE_BYTES:], self._context(purpose, owner)
            )
        except InvalidTag as exc:
            raise DecryptionError("value doesn't decrypt for this owner and purpose") from exc
        return plain.decode("utf-8")

    def needs_rewrite(self, stored: bytes) -> bool:
        """True when the value was written with an older key."""
        return not stored.startswith(self._active_id.encode("ascii") + b":")
