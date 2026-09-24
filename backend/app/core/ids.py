"""Identifiers.

Primary keys are UUID version 7 (RFC 9562): random enough to be unguessable
(74 random bits), time-ordered so B-tree indexes stay compact. Python 3.11 has
no ``uuid.uuid7``, so it is generated here.
"""

from __future__ import annotations

import os
import time
import uuid


def uuid7() -> uuid.UUID:
    unix_ms = time.time_ns() // 1_000_000
    random_bits = int.from_bytes(os.urandom(10), "big")  # 80 bits, 74 used
    rand_a = random_bits >> 68  # 12 bits
    rand_b = random_bits & ((1 << 62) - 1)  # 62 bits
    value = (unix_ms & ((1 << 48) - 1)) << 80
    value |= 0x7 << 76  # version 7
    value |= rand_a << 64
    value |= 0b10 << 62  # RFC 4122/9562 variant
    value |= rand_b
    return uuid.UUID(int=value)
