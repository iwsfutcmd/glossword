"""Finds a plain gloss for an English answer in the language being learned."""

import re
import sqlite3
import tomllib
import unicodedata
from dataclasses import dataclass, field, replace
from fnmatch import fnmatch
from pathlib import Path

from . import lexicon
from .index import SKIP, bare, key, native
from .scripts import CONVERTERS

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_LABELS = {"plural": "pl.", "third": "3sg.", "past": "past", "ing": "-ing",
                  "comparative": "+", "superlative": "++"}
#: A sense this much less translated than the word's main one is probably not what a learner
#: thinks of, so it is used only when nothing better turns up.
MINOR = 0.25
#: How many alternative translations a clue gives, best first.
MOST = 3
#: Text that is a note or broken markup, not a word: "plural: عيون", "ba(y\\n)...mange".
NOTE = re.compile(r":|\.\.\.|\\n|[\[\]^+{}]")
NAMES = {"name"}
#: Parts of words and the like, never an answer on their own.
SKIP_POS = {"prefix", "suffix", "infix", "interfix", "character", "symbol"}


@dataclass(frozen=True)
class Language:
    tag: str
    name: str = ""
    codes: list[str] = field(default_factory=list)
    strip_marks: bool = False
    skip_tags: list[str] = field(default_factory=list)
    tagged: dict[str, list[str]] = field(default_factory=dict)
    separator: str = ", "
    script: str = ""
    #: Offer words from the language's own entries next to listed translations.
    use_entries: bool = False
    fallback: str | None = None
    fallback_note: str = ""
    forms: dict[str, list[str]] = field(default_factory=dict)
    labels: dict[str, str] = field(default_factory=dict)


def language(tag: str, path: Path = ROOT / "languages.toml") -> Language:
    raw = tomllib.loads(path.read_text(encoding="utf-8")).get(tag, {})
    return Language(tag=tag, **{"name": tag, "codes": [tag], **raw})


@dataclass(frozen=True)
class Gloss:
    text: str
    #: Where it came from: "override" (the lexicon), "translation" or "reverse" (see index.py).
    source: str
    english: str = ""
    borrowed: bool = False
    pos: str = ""
    #: The inflection of the English answer, if it is an inflected form.
    feature: str = ""
    #: The foreign dictionary form behind `text`.
    word: str = ""
    #: `text` before its script was converted, which is what the lexicon keeps: converting twice
    #: changes some words.
    raw: str = ""


def is_note(text: str) -> bool:
    return bool(NOTE.search(text)) or text.count("(") != text.count(")")


def matches(tags: set[str], patterns: list[str]) -> bool:
    return any(fnmatch(t, p) for t in tags for p in patterns)


def feature(tags: str) -> str | None:
    t = set(tags.split())
    if "past" in t:
        return "past"
    if "gerund" in t or {"participle", "present"} <= t:
        return "ing"
    if "third-person" in t:
        return "third"
    return next((f for f in ("plural", "comparative", "superlative") if f in t), None)


class Glosser:
    def __init__(self, db: sqlite3.Connection, lang: Language, overrides: dict[str, str] | None = None,
                 fallback: "Glosser | None" = None):
        self.db, self.lang, self.overrides, self.fallback = db, lang, overrides or {}, fallback
        self._codes = ",".join("?" * len(lang.codes))

    def gloss(self, answer: str) -> Gloss | None:
        k = key(answer)
        if k in self.overrides:
            if self.overrides[k] == "-":
                return None
            cell = self.overrides[k]
            parts = [self._show(t.strip()) for t in re.split("[,،]", cell.lstrip(lexicon.UNREVIEWED))]
            text = self.lang.separator.join(list(dict.fromkeys(parts))[:MOST])
            # The index still knows an unreviewed word's grammar, and gets to check it.
            own = self._own(k) if cell.startswith(lexicon.UNREVIEWED) else None
            return replace(own, text=text) if own else Gloss(text, "override")
        found = self._own(k)
        if found or not self.fallback:
            return found
        borrowed = self.fallback.gloss(answer)
        if not borrowed:
            return None
        note = f" ({self.lang.fallback_note})" if self.lang.fallback_note else ""
        return replace(borrowed, text=borrowed.text + note, borrowed=True)

    def suggestions(self, answer: str, limit: int = 5) -> list[str]:
        """Doubtful candidates for an answer without a gloss, for a person to choose from."""
        found = [self._show(c[1]) for c in sorted(self._ranked(key(answer), True), reverse=True)]
        if self.fallback:
            found += self.fallback.suggestions(answer, limit)
        return list(dict.fromkeys(found))[:limit]

    def _own(self, k: str) -> Gloss | None:
        ranked = self._ranked(k)
        if not ranked:
            return None
        ranked.sort(key=lambda r: -r[0])  # stable: Wiktionary's own order breaks ties
        score, text, wpos, source, english, feat = ranked[0]
        shown, raw = self._all(ranked)
        return Gloss(shown, source, english, False, wpos, feat, text, raw)

    def _all(self, ranked: list[tuple]) -> tuple[str, str]:
        """The best trusted translations, leaving out senses far rarer than the first: as shown,
        and before script conversion."""
        best = ranked[0]
        plain, labelled = {}, {}  # shown: unconverted
        for score, text, wpos, source, english, feat in ranked:
            if score < MINOR * best[0] or (source != best[3] and not self.lang.use_entries):
                continue
            form = self._form(text, wpos, feat) if feat else self._clean(text)
            if form:
                plain.setdefault(self._show(form), form)
            else:
                shown = self._inflect(text, wpos, feat)
                labelled.setdefault(shown, shown)
        # Words that need a grammar label only stand in when there are no others.
        first = plain or labelled
        return (self.lang.separator.join(list(first)[:MOST]),
                self.lang.separator.join(list(first.values())[:MOST]))

    def _ranked(self, k: str, doubtful: bool = False) -> list[tuple]:
        # Readings of the answer: as a word in its own right, and as a form of others.
        readings = [(k, None, None, None)]
        for lemma, pos, tags in self.db.execute(
                "SELECT DISTINCT lemma, pos, tags FROM infl WHERE key=?", (k,)):
            f = feature(tags)
            if f and not SKIP & set(tags.split()):
                readings.append((key(lemma), lemma, pos, f))
        ranked = []
        for lk, lemma, pos, feat in dict.fromkeys(readings):
            top = self._weight(lk, lemma, pos)
            for score, text, wpos, source, english in self._candidates(lk, lemma, pos, top, doubtful):
                ranked.append((score, text, wpos, source, english, feat or ""))
        return ranked

    def _weight(self, k, lemma, pos) -> int:
        """How widely translated the reading's main sense is, in any language."""
        n = self.db.execute(
            "SELECT max(langs) FROM tr WHERE key=? AND (? IS NULL OR (en=? AND pos=?))",
            (k, lemma, lemma, pos)).fetchone()[0]
        return n or 0

    def _candidates(self, k, lemma, pos, top, doubtful=False):
        codes = [*self.lang.codes, *self.lang.tagged]
        marks = ",".join("?" * len(codes))
        where = f"key=? AND lang IN ({marks}) AND (? IS NULL OR (en=? AND pos=?))"
        for en, wpos, langs, ord_, lang, word, tags in self.db.execute(
                f"SELECT en, pos, langs, ord, lang, word, tags FROM tr WHERE {where} ORDER BY rowid",
                (k, *codes, lemma, lemma, pos)):
            t = set(tags.split())
            if is_note(word):
                continue
            if wpos in SKIP_POS or t & SKIP or matches(t, self.lang.skip_tags) or key(word) == k:
                continue
            if lang in self.lang.tagged and not matches(t, self.lang.tagged[lang]):
                continue
            score = langs * (1 if langs >= MINOR * top else 0.1)
            if wpos in NAMES or en != en.lower():
                score *= 0.5
            yield score - codes.index(lang) * 0.01, word, wpos, "translation", en
        # Foreign entries glossed with just this word. That alone is weak: بعوضة (mosquito) is
        # glossed "pest" too. So take only an entry's first gloss, and not a word known as the
        # translation of other English words but not of this one.
        if k == "etc":  # "a stall, stand, etc."
            return
        codes = self.lang.codes
        for en, wpos, ord_, lang, word in self.db.execute(
                f"SELECT en, pos, ord, lang, word FROM rev WHERE key=? AND lang IN ({self._codes}) "
                "AND (? IS NULL OR pos=?) ORDER BY rowid", (k, *codes, pos, pos)):
            if wpos in SKIP_POS or key(word) == k or is_note(word):
                continue
            if not doubtful and (ord_ or self._means_other(word, k)):
                continue
            score = max(top, 1) * (0.3 if ord_ == 0 else 0.05 / ord_)
            if wpos in NAMES or en != en.lower():
                score *= 0.5
            yield score - codes.index(lang) * 0.01, word, wpos, "reverse", en

    def same_word(self, answer: str) -> bool:
        """Whether a translation is spelled just like the answer (Dutch "bed"). It can't be the
        clue, and what is left without it is second best."""
        k = key(answer)
        return any(key(word) == k for (word,) in self.db.execute(
            f"SELECT word FROM tr WHERE key=? AND lang IN ({self._codes})", (k, *self.lang.codes)))

    def round_trips(self, g: Gloss) -> bool:
        """Whether the foreign word leads back to this English one rather than a better match.

        منقار translates "bill", but it is the word for "beak".
        """
        if g.borrowed:
            return self.fallback.round_trips(replace(g, borrowed=False))
        codes = [*self.lang.codes, *self.lang.tagged]
        marks = ",".join("?" * len(codes))
        target = bare(native(g.word))
        weights: dict[str, int] = {}
        for (k,) in self.db.execute(
                f"SELECT DISTINCT key FROM known WHERE word=? AND lang IN ({marks})", (target, *codes)).fetchall():
            for word, langs in self.db.execute(
                    f"SELECT word, langs FROM tr WHERE key=? AND lang IN ({marks})", (k, *codes)):
                if bare(native(word)) == target:
                    weights[k] = max(weights.get(k, 0), langs)
        mine = weights.get(key(g.english), 0)
        return not weights or (mine > 0 and mine >= 0.8 * max(weights.values()))

    def _means_other(self, word: str, k: str) -> bool:
        langs = [*self.lang.codes, *(self.fallback.lang.codes if self.fallback else [])]
        known = {r[0] for r in self.db.execute(
            f"SELECT key FROM known WHERE word=? AND lang IN ({','.join('?' * len(langs))})",
            (bare(native(word)), *langs))}
        return bool(known) and k not in known

    def has_form(self, g: Gloss) -> bool:
        """Whether an inflected answer's gloss is itself inflected, rather than labelled."""
        owner = self.fallback if g.borrowed else self
        return owner._form(g.word, g.pos, g.feature) is not None

    def _inflect(self, text: str, pos: str, feat: str | None) -> str:
        if not feat:
            return self._show(text)
        form = self._form(text, pos, feat)
        if form:
            return self._show(form)
        label = self.lang.labels.get(feat, DEFAULT_LABELS[feat])
        return f"{self._show(text)} ({label})"

    def _form(self, text: str, pos: str, feat: str) -> str | None:
        for tags in self.lang.forms.get(feat, []):
            if tags == "=":
                return self._clean(text)
            for word in dict.fromkeys((native(text), bare(native(text)))):
                row = self.db.execute(
                    f"SELECT form FROM form WHERE lang IN ({self._codes}) AND word=? AND pos=? "
                    "AND tags=? ORDER BY rowid", (*self.lang.codes, word, pos, tags)).fetchone()
                if row:
                    return self._clean(row[0])
        return None

    def _clean(self, text: str) -> str:
        # "絕對 /绝对" lists alternatives; one is enough for a clue.
        text = re.split(r"\s*/\s*|\s*[,،]\s*", native(text))[0]
        text = re.sub("[\u200e\u200f\u202a-\u202e\u2066-\u2069]", "", text)  # stray direction marks
        return re.sub(r"^(.+) \(\1\)$", r"\1", text)  # "cinta (cinta)"

    def _show(self, text: str) -> str:
        text = self._clean(text)
        if self.lang.script:
            text = CONVERTERS[self.lang.script](text)
        return bare(text) if self.lang.strip_marks else unicodedata.normalize("NFC", text)


def glosser(tag: str, database: Path = ROOT / "data" / "glosses.sqlite") -> Glosser:
    if not database.exists():
        raise SystemExit(f"No gloss index at {database}. Build it: python -m glossword index <dump>")
    db = sqlite3.connect(f"file:{database}?mode=ro", uri=True)

    def make(t: str, seen: frozenset[str]) -> Glosser:
        if t in seen:
            raise ValueError(f"languages.toml: fallback loop at {t}")
        lang = language(t)
        back = make(lang.fallback, seen | {t}) if lang.fallback else None
        return Glosser(db, lang, lexicon.load(t), back)

    return make(tag, frozenset())


def record(g: Glosser, answers: list[str]) -> int:
    """Adds the language's own glosses for these answers to the lexicon."""
    name = g.lang.tag.split("-")[0] if g.lang.script else g.lang.tag
    found = {a: g.gloss(a) for a in answers}
    return lexicon.add(name, {a: x.raw for a, x in found.items()
                              if x and not x.borrowed and x.source != "override"})
