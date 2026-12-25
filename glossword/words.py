"""The words a generated puzzle may use: common and plainly glossed."""

from dataclasses import dataclass

from wordfreq import top_n_list, zipf_frequency

from .gloss import Gloss, Glosser
from .index import key

#: The lowest Zipf frequency allowed (6 is "people", 4 "muscle", 3 "beak").
LEVELS = {"easy": 4.2, "medium": 3.6, "hard": 3.0, "expert": 2.4}
POS = {"noun", "verb", "adj", "adv", "num", "prep", "pron", "conj", "det", "intj", "particle"}


@dataclass(frozen=True)
class Word:
    answer: str
    gloss: Gloss
    zipf: float

    @property
    def lemma(self) -> str:
        return key(self.gloss.english or self.answer)


def pool(glosser: Glosser, level: str, longest: int) -> list[Word]:
    found = []
    for text in top_n_list("en", 60000, wordlist="best"):
        zipf = zipf_frequency(text, "en")
        if zipf < LEVELS[level]:
            break
        if not (3 <= len(text) <= longest and text.isascii() and text.isalpha()):
            continue
        g = glosser.gloss(text)
        if g is None or g.source == "override":
            if g and text not in map(key, g.text.split(glosser.lang.separator)):
                found.append(Word(text.upper(), g, zipf))
            continue
        if g.pos not in POS or g.english != g.english.lower() or " " in g.english \
                or g.text.startswith("-") or g.text.endswith("-"):
            continue
        # A label such as "(pl.)" gives away grammar the language may lack: skip those words.
        if g.feature and not glosser.has_form(g):
            continue
        if glosser.round_trips(g) and not glosser.same_word(text):
            found.append(Word(text.upper(), g, zipf))
    return found
