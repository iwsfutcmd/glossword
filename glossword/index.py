"""Builds data/glosses.sqlite from a wiktextract dump (raw-wiktextract-data.jsonl).

Every language in the dump is indexed in one pass, so adding a language later needs no rebuild.

- tr:   translations listed under English entries, by sense. `langs` counts the languages that
        translate the sense, which is a good proxy for how basic it is.
- rev:  the other direction: foreign entries whose English gloss is just the word.
- known: which English words a foreign word translates, to judge `rev` by.
- infl: English inflected forms and their lemmas (coats -> coat, plural).
- form: a foreign word's own inflected forms (plurals and the like).
"""

import csv
import json
import os
import re
import sqlite3
import sys
import tempfile
import unicodedata
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

SKIP = {"obsolete", "archaic", "dated", "historical", "rare"}
NOT_FORMS = {"canonical", "romanization", "alternative", "table-tags", "inflection-template", "class"}
TABLES = {
    "tr": "key, en, pos, sense, langs INTEGER, ord INTEGER, lang, word, roman, tags",
    "rev": "key, en, pos, ord INTEGER, lang, word, roman",
    "infl": "key, lemma, pos, tags",
    "form": "lang, word, pos, tags, form, roman",
}


def key(text: str) -> str:
    """An answer as it sits in the grid: letters only, no accents, lower case."""
    text = unicodedata.normalize("NFKD", text).lower()
    return re.sub("[^a-z]", "", text)


def clean(text: str) -> str:
    text = unicodedata.normalize("NFC", text or "")
    return re.sub(r"\s+", " ", text).strip()


def bare(text: str) -> str:
    """Without combining marks that are optional vowels; letters such as أ and é stay whole."""
    text = "".join(c for c in unicodedata.normalize("NFC", text) if unicodedata.category(c) != "Mn")
    return text.replace("\u0671", "\u0627").replace("\u0640", "")


def native(text: str) -> str:
    """Drops notes left in a non-Latin word: 'فَرَنْسَا f or فَرَنْسَة', 'طبش I'."""
    if text and not re.match(r"[a-z]", unicodedata.normalize("NFKD", text), re.I):
        text = re.split(r"\s+(?=[A-Za-z])", text)[0]
    return text


def add_known(db: sqlite3.Connection) -> None:
    """known: which English words each foreign word is listed as a translation of."""
    db.create_function("bare", 1, lambda t: bare(native(t)), deterministic=True)
    db.execute("DROP TABLE IF EXISTS known")
    db.execute("CREATE TABLE known AS SELECT DISTINCT lang, bare(word) AS word, key FROM tr")
    db.execute("CREATE INDEX known_i ON known(lang, word)")


def simple_glosses(gloss: str):
    """The bare English equivalents in a gloss: 'to agree, to concur' -> agree, concur."""
    gloss = re.sub(r"\([^)]*\)", "", gloss).rstrip(". ")
    for part in re.split(r"[,;]", gloss):
        part = re.sub(r"^(to|an?|the) ", "", part.strip())
        if part and len(part.split()) <= 3 and re.fullmatch(r"[\w' .-]+", part):
            yield part


def rows(d: dict):
    word, lang, pos = d.get("word"), d.get("lang_code"), d.get("pos", "")
    senses = d.get("senses", [])
    if not word or not lang:
        return
    if lang == "en":
        k = key(word)
        if not k:
            return
        for s in senses:
            for f in s.get("form_of", []):
                yield "infl", (k, clean(f.get("word")), pos, " ".join(sorted(s.get("tags", []))))
        groups: dict[str, list] = {}
        blocks = [d.get("translations", [])] + [s.get("translations", []) for s in senses]
        for t in (t for b in blocks for t in b):
            if t.get("word") and (t.get("lang_code") or t.get("code")):
                groups.setdefault(t.get("sense", ""), []).append(t)
        for i, (sense, ts) in enumerate(groups.items()):
            n = len({t.get("lang_code") or t.get("code") for t in ts})
            for t in ts:
                yield "tr", (k, word, pos, clean(sense), n, i, t.get("lang_code") or t.get("code"),
                             clean(t["word"]), clean(t.get("roman")), " ".join(t.get("tags", [])))
        return
    if lang == "mul" or pos in ("character", "symbol", "romanization"):
        return
    lemma = False
    roman = next((f["form"] for f in d.get("forms", [])
                  if "romanization" in f.get("tags", []) and f.get("form")), "")
    canon = next((f["form"] for f in d.get("forms", [])
                  if "canonical" in f.get("tags", []) and f.get("form")), word)
    n = 0
    for s in senses:
        if "form_of" in s or "alt_of" in s or SKIP & set(s.get("tags", [])):
            continue
        lemma = True
        for part in simple_glosses((s.get("glosses") or [""])[-1]):
            if key(part):
                yield "rev", (key(part), part, pos, n, lang, clean(canon), clean(roman))
            n += 1
    if lemma:
        for f in d.get("forms", []):
            tags = f.get("tags", [])
            if f.get("form") and "source" not in f and 0 < len(tags) <= 3 and not NOT_FORMS & set(tags):
                yield "form", (lang, word, pos, " ".join(sorted(tags)), clean(f["form"]),
                               clean(f.get("roman")))


def _scan(job):
    path, start, end, out = job
    files = {t: open(f"{out}.{t}", "w", encoding="utf-8", newline="") for t in TABLES}
    writers = {t: csv.writer(f) for t, f in files.items()}
    bad = 0
    with open(path, "rb") as f:
        if start:
            f.seek(start - 1)
            f.readline()
        while f.tell() < end:
            line = f.readline()
            if not line:
                break
            try:
                d = json.loads(line)
            except ValueError:
                bad += 1
                continue
            for table, row in rows(d):
                writers[table].writerow(row)
    for f in files.values():
        f.close()
    return out, bad


def build(dump: Path, target: Path, workers: int | None = None) -> None:
    workers = workers or max(1, (os.cpu_count() or 2) - 3)
    size = dump.stat().st_size
    target.parent.mkdir(parents=True, exist_ok=True)
    partial = target.with_suffix(".part")
    partial.unlink(missing_ok=True)
    with tempfile.TemporaryDirectory(dir=target.parent) as tmp:
        n = workers * 4
        jobs = [(str(dump), size * i // n, size * (i + 1) // n, f"{tmp}/{i}") for i in range(n)]
        db = sqlite3.connect(partial)
        db.execute("PRAGMA journal_mode=OFF")
        db.execute("PRAGMA synchronous=OFF")
        for table, cols in TABLES.items():
            db.execute(f"CREATE TABLE {table} ({cols})")
        bad = 0
        with ProcessPoolExecutor(workers) as pool:
            for out, b in pool.map(_scan, jobs):
                bad += b
                for table, cols in TABLES.items():
                    marks = ",".join("?" * (cols.count(",") + 1))
                    with open(f"{out}.{table}", encoding="utf-8", newline="") as f:
                        db.executemany(f"INSERT INTO {table} VALUES ({marks})", csv.reader(f))
                    os.unlink(f"{out}.{table}")
        add_known(db)
        db.execute("CREATE INDEX tr_i ON tr(key, lang)")
        db.execute("CREATE INDEX rev_i ON rev(key, lang)")
        db.execute("CREATE INDEX infl_i ON infl(key)")
        db.execute("CREATE INDEX form_i ON form(lang, word)")
        db.commit()
        for table in TABLES:
            print(table, db.execute(f"SELECT count(*) FROM {table}").fetchone()[0])
        db.close()
        if bad:
            print(f"{bad} unreadable lines skipped", file=sys.stderr)
    partial.replace(target)
