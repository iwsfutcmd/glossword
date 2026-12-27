"""Rewrites glosses in one script, for languages whose Wiktionary entries mix several.

Javanese goes through the owner's transliterasi-jawa (sibling checkout; CLAUDE.md says how it is installed).
"""

import re
from functools import cache

AKSARA = re.compile("[\ua980-\ua9df]")


def _plain(text: str) -> str:
    """Scholarly letters as everyday ones: ireŋ, hirěng -> ireng, hireng."""
    return text.replace("ŋ", "ng").replace("ě", "e")


@cache
def javanese_latin(text: str) -> str:
    from transliterasi_jawa import normalize, transliterate
    text = _plain(text)
    return transliterate(text) if AKSARA.search(text) else normalize(text)


@cache
def javanese_aksara(text: str) -> str:
    from transliterasi_jawa import latin_to_aksara
    return text if AKSARA.search(text) else latin_to_aksara(_plain(text))


CONVERTERS = {"javanese-latin": javanese_latin, "javanese-aksara": javanese_aksara}
