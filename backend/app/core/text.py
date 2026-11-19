"""Characters that change how text looks without being seen (SEC-023).

A right-to-left override turns ``Ravi\u202eloh`` into what reads as a different
name, and zero-width characters make two names that look identical compare as
different (or a blocked word pass a filter). None of them is something a
student types on purpose, so every piece of free text — names, bios, prompts,
messages, captions, answers — has them removed before it is checked or stored.

What stays: the zero-width joiner and non-joiner, which Hindi, Bengali and other
Indic scripts need to spell words correctly and which emoji sequences (a
profession, a family) are built from, and the tag characters inside the
flags of England, Scotland and Wales.
"""

from __future__ import annotations

import unicodedata

_KEEP = frozenset({"\u200c", "\u200d"})  # ZWNJ, ZWJ
_TAGS = range(0xE0020, 0xE0080)  # inside subdivision flags
# Not format characters, but blank all the same: names made of nothing.
_BLANK = frozenset({"\u115f", "\u1160", "\u3164", "\uffa0", "\u2800"})
# Scripts whose letters pass for Latin ones (Cyrillic and Greek a, o, e, p...).
_LOOKALIKE_SCRIPTS = frozenset({"CYRILLIC", "GREEK"})


def strip_invisible(text: str) -> str:
    """``text`` without bidirectional controls, zero-width characters and other
    invisible formatting (Unicode category Cf), keeping what scripts and emoji need."""
    return "".join(
        ch
        for ch in text
        if ch in _KEEP
        or ord(ch) in _TAGS
        or (ch not in _BLANK and unicodedata.category(ch) != "Cf")
    )


def _script(ch: str) -> str | None:
    name = unicodedata.name(ch, "")
    return name.split(" ", 1)[0] if name else None


def mixes_lookalike_scripts(text: str) -> bool:
    """Whether ``text`` spells with Latin letters and Cyrillic or Greek ones
    together: how a name is made to look like someone else's."""
    scripts = {_script(ch) for ch in text if ch.isalpha()}
    return "LATIN" in scripts and bool(scripts & _LOOKALIKE_SCRIPTS)
