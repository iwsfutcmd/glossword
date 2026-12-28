"""The lexicon: every reviewed or used word, a row per English word and a column per language. It is
katantra/words/en/translations.tsv, in the submodule Katantra (CLAUDE.md, "The lexicon").

A cell lists translations, best first, separated by commas. "-" means never use the word in that
language, "~" in front means it came from Wiktionary and nobody has reviewed it, and an empty cell
means nothing is recorded yet. All of a language's scripts share one column (jv), unless one can't be made from another (chg-Latn). An invisible
character, such as the zero-width non-joiner, is a \\uXXXX escape in the file.
"""

import fcntl
import re
import unicodedata
from pathlib import Path

from .index import key

PATH = Path(__file__).resolve().parent.parent / "katantra/words/en/translations.tsv"
UNREVIEWED = "~"


def _show(text: str) -> str:
    return "".join(f"\\u{ord(c):04X}" if unicodedata.category(c) == "Cf" else c for c in text)


def _read(text: str) -> str:
    return re.sub(r"\\u([0-9A-Fa-f]{4})", lambda m: chr(int(m[1], 16)), text)


def parse(text: str) -> tuple[list[str], dict[str, dict[str, str]]]:
    lines = unicodedata.normalize("NFC", text).splitlines()
    columns = lines[0].split("\t")[1:] if lines else []
    rows = {}
    for n, line in enumerate(lines[1:], 2):
        word, *cells = line.split("\t")
        if key(word) in rows:
            raise ValueError(f"lexicon line {n}: {word} is there twice")
        if len(cells) > len(columns):
            raise ValueError(f"lexicon line {n}: {word} has more cells than there are languages")
        rows[key(word)] = {c: _read(v.strip()) for c, v in zip(columns, cells) if v.strip()}
    return columns, rows


def dump(columns: list[str], rows: dict[str, dict[str, str]]) -> str:
    lines = [["english", *columns]]
    lines += [[word, *(_show(rows[word].get(c, "")) for c in columns)] for word in sorted(rows)]
    return "".join("\t".join(line) + "\n" for line in lines)


def column(tag: str, columns: list[str]) -> str:
    return tag if tag in columns else tag.split("-")[0]


def load(tag: str, path: Path = PATH) -> dict[str, str]:
    if not path.exists():
        if path == PATH:  # without it, every gloss would be Wiktionary's, and nothing would say so
            raise SystemExit(f"{path} is missing: run `git submodule update --init`")
        return {}
    columns, rows = parse(path.read_text(encoding="utf-8"))
    c = column(tag, columns)
    return {word: cells[c] for word, cells in rows.items() if c in cells}


def add(name: str, found: dict[str, str], path: Path = PATH) -> int:
    """Records unreviewed translations in column `name`, never changing a cell already filled.
    The file is locked, so languages can be generated side by side."""
    path.touch()
    with path.open("r+", encoding="utf-8") as f:
        fcntl.flock(f, fcntl.LOCK_EX)
        columns, rows = parse(f.read())
        if name not in columns:
            columns.append(name)
        added = 0
        for word, text in found.items():
            cells = rows.setdefault(key(word), {})
            if name not in cells:
                cells[name] = UNREVIEWED + text
                added += 1
        if added:
            text = dump(columns, rows)
            f.seek(0)
            f.write(text)
            f.truncate()
    return added
